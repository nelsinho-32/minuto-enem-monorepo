import { Queue, Worker, type Job, type ConnectionOptions } from "bullmq";
import IORedis from "ioredis";
import { withDistributedLock } from "../lib/distributed-lock";
import { recoverStaleProcessingEssays } from "./essay-pregrade.queue";
import { announcementService } from "../services/announcement.service";
import { streakService } from "../services/streak.service";
import { refreshSisuCutoffHistory } from "../services/sisu-cutoff-import.service";
import { purgeOrphanStoredFiles } from "../services/storage.service";

export const MAINTENANCE_QUEUE_NAME = "system-maintenance-queue";

export type MaintenanceJobType =
  | "recover-stale-essays"
  | "dispatch-scheduled-announcements"
  | "process-daily-streak-inactivity"
  | "purge-orphan-uploads"
  | "refresh-sisu-cutoff-history";

export interface MaintenanceJobPayload {
  type: MaintenanceJobType;
}

interface MaintenanceJobSpec {
  type: MaintenanceJobType;
  everyMs: number;
  lockTtlMs: number;
  runOnStartup?: boolean;
}

const JOB_SPECS: MaintenanceJobSpec[] = [
  {
    type: "recover-stale-essays",
    everyMs: 3 * 60_000,
    lockTtlMs: 2 * 60_000,
    runOnStartup: true,
  },
  {
    type: "dispatch-scheduled-announcements",
    everyMs: 60_000,
    lockTtlMs: 50_000,
    runOnStartup: false,
  },
  {
    type: "process-daily-streak-inactivity",
    everyMs: 60 * 60_000, // Verificação horária idempotente (substitui setInterval de 24h)
    lockTtlMs: 15 * 60_000,
    runOnStartup: false,
  },
  {
    type: "purge-orphan-uploads",
    everyMs: 30 * 60_000,
    lockTtlMs: 5 * 60_000,
    runOnStartup: false,
  },
  {
    type: "refresh-sisu-cutoff-history",
    everyMs: 24 * 60 * 60_000,
    lockTtlMs: 30 * 60_000,
    runOnStartup: true,
  },
];

let maintenanceQueue: Queue<MaintenanceJobPayload> | null = null;
let maintenanceWorker: Worker<MaintenanceJobPayload> | null = null;
let redisConn: IORedis | null = null;
const fallbackTimers: NodeJS.Timeout[] = [];

/**
 * Executa um job de manutenção de forma idempotente e protegido por lock distribuído.
 */
export async function executeMaintenanceJob(
  type: MaintenanceJobType
): Promise<{ acquired: boolean }> {
  const spec = JOB_SPECS.find((s) => s.type === type);
  const lockTtlMs = spec?.lockTtlMs ?? 55_000;

  return withDistributedLock(`maintenance:${type}`, lockTtlMs, async () => {
    switch (type) {
      case "recover-stale-essays":
        await recoverStaleProcessingEssays();
        break;
      case "dispatch-scheduled-announcements":
        await announcementService.dispatchDueScheduledAnnouncements();
        break;
      case "process-daily-streak-inactivity":
        await streakService.processDailyInactivityJob();
        break;
      case "purge-orphan-uploads":
        await purgeOrphanStoredFiles();
        break;
      case "refresh-sisu-cutoff-history": {
        const result = await refreshSisuCutoffHistory();
        console.info(
          `[SISU Import] ${result.recordsImported} registros em ${result.reportsImported} relatórios (${result.years.join(", ")}).`
        );
        break;
      }
    }
  });
}

export async function startMaintenanceScheduler(options?: {
  runScheduler?: boolean;
  runWorker?: boolean;
}): Promise<{ mode: "bullmq" | "local-fallback" | "disabled" }> {
  const runScheduler = options?.runScheduler ?? true;
  const runWorker = options?.runWorker ?? true;

  if (process.env.NODE_ENV === "test" || process.env.VITEST === "true") {
    return { mode: "disabled" };
  }

  // Executa jobs marcados como runOnStartup (com lock distribuído)
  for (const spec of JOB_SPECS) {
    if (spec.runOnStartup && runWorker) {
      void executeMaintenanceJob(spec.type).catch((error) => {
        console.error(`[Maintenance Startup Error][${spec.type}]:`, error);
      });
    }
  }

  const redisUrl = (process.env.REDIS_URL || "").trim();
  if (redisUrl) {
    try {
      redisConn = new IORedis(redisUrl, {
        maxRetriesPerRequest: null,
        enableReadyCheck: false,
        lazyConnect: true,
        retryStrategy: (times) => (times > 3 ? null : Math.min(times * 250, 1500)),
      });

      const bullConnection = redisConn as unknown as ConnectionOptions;

      maintenanceQueue = new Queue<MaintenanceJobPayload>(
        MAINTENANCE_QUEUE_NAME,
        {
          connection: bullConnection,
          defaultJobOptions: {
            attempts: 2,
            removeOnComplete: 50,
            removeOnFail: 100,
          },
        }
      );

      if (runScheduler) {
        for (const spec of JOB_SPECS) {
          await maintenanceQueue.upsertJobScheduler(
            `scheduler:${spec.type}`,
            { every: spec.everyMs },
            {
              name: spec.type,
              data: { type: spec.type },
            }
          );
        }
      }

      if (runWorker) {
        maintenanceWorker = new Worker<MaintenanceJobPayload>(
          MAINTENANCE_QUEUE_NAME,
          async (job: Job<MaintenanceJobPayload>) => {
            await executeMaintenanceJob(job.data.type);
          },
          {
            connection: bullConnection,
            concurrency: 1,
          }
        );
        maintenanceWorker.on("failed", (job, error) => {
          console.error(
            `[Maintenance Job Failed][${job?.data.type ?? "unknown"}]:`,
            error
          );
        });
      }

      return { mode: "bullmq" };
    } catch (err) {
      console.warn(
        "⚠️ [MaintenanceQueue] Falha ao conectar no Redis para BullMQ. Ativando fallback controlado:",
        err instanceof Error ? err.message : err
      );
      await stopMaintenanceScheduler();
    }
  }

  if (process.env.NODE_ENV === "production" && !runWorker) {
    return { mode: "disabled" };
  }

  if (process.env.NODE_ENV === "production") {
    console.warn(
      "⚠️ [MaintenanceQueue] REDIS_URL não definida em produção. Configure REDIS_URL e rode `npm run start:worker` em processo dedicado para múltiplas instâncias."
    );
  }

  if (runWorker) {
    for (const spec of JOB_SPECS) {
      const timer = setInterval(() => {
        void executeMaintenanceJob(spec.type).catch((err) => {
          console.error(`[Maintenance Fallback Error][${spec.type}]:`, err);
        });
      }, spec.everyMs);
      timer.unref();
      fallbackTimers.push(timer);
    }
    return { mode: "local-fallback" };
  }

  return { mode: "disabled" };
}

export async function stopMaintenanceScheduler(): Promise<void> {
  while (fallbackTimers.length > 0) {
    const timer = fallbackTimers.pop();
    if (timer) clearInterval(timer);
  }

  if (maintenanceWorker) {
    await maintenanceWorker.close().catch(() => {});
    maintenanceWorker = null;
  }

  if (maintenanceQueue) {
    await maintenanceQueue.close().catch(() => {});
    maintenanceQueue = null;
  }

  if (redisConn) {
    const conn = redisConn;
    redisConn = null;
    await conn.quit().catch(() => {
      conn.disconnect();
    });
  }
}
