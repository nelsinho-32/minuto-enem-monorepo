import { Queue, Worker, type Job } from "bullmq";
import IORedis from "ioredis";
import { prisma } from "../lib/prisma";
import { runEssayGraderAgent } from "../ai/agents/essay-grader.agent";
import { realtimeNotificationService } from "../services/realtime-notification.service";

export const ESSAY_PREGRADE_QUEUE_NAME = "essay-pregrade-queue";

export interface EssayPregradeJobPayload {
  essayId: string;
  imageUrl: string;
  themeTitle: string;
  themeTopic: string | null;
  themeDescription: string | null;
  studentName: string | null;
  teacherId: string | null;
  classroomId: string | null;
  actor: {
    userId: string;
    schoolId: string | null;
    role: string;
  };
}

let bullQueue: Queue<EssayPregradeJobPayload> | null = null;
let bullWorker: Worker<EssayPregradeJobPayload> | null = null;
let bullConnection: IORedis | null = null;
let redisHealthy = false;
let initializationAttempted = false;

/**
 * Executa o pipeline HITL de pré-correção de redação por IA,
 * atualiza `aiStatus`, `aiDraftFeedback` e `aiGradedAt` no banco,
 * e emite notificação em tempo real via Socket.IO para o professor/avaliador.
 */
export async function executeEssayPregradeJob(
  payload: EssayPregradeJobPayload
) {
  await prisma.essaySubmission
    .update({
      where: { id: payload.essayId },
      data: { aiStatus: "PROCESSING" },
    })
    .catch(() => undefined);

  try {
    const aiDraft = await runEssayGraderAgent({
      essayId: payload.essayId,
      imageUrl: payload.imageUrl,
      themeTitle: payload.themeTitle,
      themeTopic: payload.themeTopic,
      themeDescription: payload.themeDescription,
      studentName: payload.studentName,
      actor: payload.actor,
    });

    const updatedEssay = await prisma.essaySubmission.update({
      where: { id: payload.essayId },
      data: {
        aiStatus: "COMPLETED",
        aiDraftFeedback: JSON.parse(JSON.stringify(aiDraft)),
        aiGradedAt: new Date(),
      },
      include: {
        student: {
          select: { id: true, name: true, email: true },
        },
        task: {
          select: {
            id: true,
            title: true,
            topic: true,
            description: true,
            dueDate: true,
            classroomId: true,
            classroom: {
              select: { id: true, name: true, code: true },
            },
          },
        },
        correctedBy: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    const targetRecipients = Array.from(
      new Set([payload.actor.userId, payload.teacherId].filter(Boolean) as string[])
    );

    for (const recipientId of targetRecipients) {
      await realtimeNotificationService
        .notifyUser(recipientId, {
          type: "ESSAY_GRADED",
          title: `Pré-correção IA concluída (${aiDraft.notaTotal}/1000 pts)`,
          body: `O rascunho da Cartilha INEP 2026 para ${
            payload.studentName || "o aluno"
          } em "${payload.themeTitle}" está pronto para revisão do professor.`,
          route: `/teacher/essays/${payload.essayId}`,
          routeParams: { id: payload.essayId },
        })
        .catch(() => undefined);
    }

    return {
      essay: updatedEssay,
      aiDraft,
    };
  } catch (err) {
    await prisma.essaySubmission
      .update({
        where: { id: payload.essayId },
        data: { aiStatus: "ERROR" },
      })
      .catch(() => undefined);
    throw err;
  }
}

/**
 * Inicializa (lazy) a conexão BullMQ + Redis caso `REDIS_URL` esteja configurada.
 * Em ambientes sem Redis (testes locais / sandbox), faz fallback gracioso em memória (`setImmediate`).
 */
export function ensureEssayPregradeQueueInitialized(options?: {
  forceWorker?: boolean;
}): boolean {
  if (initializationAttempted) {
    return redisHealthy;
  }
  initializationAttempted = true;

  const redisUrl = (process.env.REDIS_URL || "").trim();
  if (!redisUrl || process.env.NODE_ENV === "test") {
    redisHealthy = false;
    return false;
  }

  const shouldStartWorker =
    options?.forceWorker === true ||
    process.env.RUN_EMBEDDED_WORKERS !== "false";

  try {
    const connection = new IORedis(redisUrl, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      lazyConnect: true,
      retryStrategy: (times) => (times > 2 ? null : Math.min(times * 200, 1000)),
    });
    bullConnection = connection;

    connection.on("error", () => {
      redisHealthy = false;
    });

    bullQueue = new Queue<EssayPregradeJobPayload>(ESSAY_PREGRADE_QUEUE_NAME, {
      connection: connection as unknown as import("bullmq").ConnectionOptions,
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 1500,
        },
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    });

    if (shouldStartWorker) {
      bullWorker = new Worker<EssayPregradeJobPayload>(
        ESSAY_PREGRADE_QUEUE_NAME,
        async (job: Job<EssayPregradeJobPayload>) => {
          return executeEssayPregradeJob(job.data);
        },
        {
          connection: connection as unknown as import("bullmq").ConnectionOptions,
          concurrency: 3,
        }
      );

      bullWorker.on("error", () => {
        redisHealthy = false;
      });
    }

    redisHealthy = true;
    return true;
  } catch {
    redisHealthy = false;
    return false;
  }
}

export async function closeEssayPregradeQueue(): Promise<void> {
  if (bullWorker) {
    await bullWorker.close().catch(() => {});
    bullWorker = null;
  }
  if (bullQueue) {
    await bullQueue.close().catch(() => {});
    bullQueue = null;
  }
  if (bullConnection) {
    await bullConnection.quit().catch(() => {
      bullConnection?.disconnect();
    });
    bullConnection = null;
  }
  redisHealthy = false;
  initializationAttempted = false;
}

/**
 * Enfileira uma pré-correção de redação via BullMQ (quando Redis está ativo)
 * ou dispara em background via `setImmediate` (fallback resiliente sem bloquear HTTP).
 */
export async function enqueueEssayPregradeJob(
  payload: EssayPregradeJobPayload
): Promise<{
  queued: boolean;
  provider: "bullmq" | "in-memory-fallback";
  jobId: string;
}> {
  const hasBull = ensureEssayPregradeQueueInitialized();

  await prisma.essaySubmission
    .update({
      where: { id: payload.essayId },
      data: { aiStatus: "PROCESSING" },
    })
    .catch(() => undefined);

  if (hasBull && bullQueue) {
    try {
      const job = await bullQueue.add("pregrade-essay", payload, {
        jobId: `essay-pregrade-${payload.essayId}-${Date.now()}`,
      });
      return {
        queued: true,
        provider: "bullmq",
        jobId: String(job.id || payload.essayId),
      };
    } catch {
      // Fallback para processamento assíncrono in-memory caso o Redis caia no meio
    }
  }

  if (!hasBull && process.env.NODE_ENV !== "test" && !process.env.VITEST) {
    console.warn(
      "⚠️ [EssayPregradeQueue] REDIS_URL ausente/indisponível — processando em memória (sem persistência se a API reiniciar)."
    );
  }

  const fallbackJobId = `mem-essay-pregrade-${payload.essayId}-${Date.now()}`;
  setImmediate(() => {
    void executeEssayPregradeJob(payload).catch(() => undefined);
  });

  return {
    queued: true,
    provider: "in-memory-fallback",
    jobId: fallbackJobId,
  };
}

/**
 * Recupera redações que ficaram presas em `aiStatus = "PROCESSING"` após reinicialização
 * da API (quando rodando sem Redis/BullMQ), retornando-as para `"IDLE"` para novo disparo.
 */
export async function recoverStaleProcessingEssays(
  staleMinutes = 10
): Promise<number> {
  try {
    const cutoff = new Date(Date.now() - staleMinutes * 60 * 1000);
    const result = await prisma.essaySubmission.updateMany({
      where: {
        aiStatus: "PROCESSING",
        updatedAt: { lt: cutoff },
      },
      data: { aiStatus: "IDLE" },
    });
    if (result.count > 0) {
      console.log(
        `♻️ [EssayPregradeQueue] ${result.count} redação(ões) presa(s) em PROCESSING recuperada(s) para IDLE.`
      );
    }
    return result.count;
  } catch {
    return 0;
  }
}
