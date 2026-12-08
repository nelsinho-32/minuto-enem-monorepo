import "dotenv/config";
import { initSentry } from "./sentry";
import { assertSecurityConfiguration } from "./config/security";
import { closePrismaConnection } from "./lib/prisma";
import { closeDistributedLockRedis } from "./lib/distributed-lock";
import {
  ensureEssayPregradeQueueInitialized,
  closeEssayPregradeQueue,
} from "./queues/essay-pregrade.queue";
import {
  startMaintenanceScheduler,
  stopMaintenanceScheduler,
} from "./queues/maintenance.queue";

initSentry();
assertSecurityConfiguration();

let isShuttingDown = false;

async function bootstrapWorker(): Promise<void> {
  const essayBullActive = ensureEssayPregradeQueueInitialized({
    forceWorker: true,
  });
  const maintenance = await startMaintenanceScheduler({
    runScheduler: true,
    runWorker: true,
  });

  console.log(
    `⚙️ [Minuto ENEM Worker] Processo de filas iniciado | EssayQueue=${
      essayBullActive ? "BULLMQ" : "FALLBACK"
    } | Maintenance=${maintenance.mode.toUpperCase()}`
  );
}

async function shutdownWorker(signal: string): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`\n🛑 [Worker Shutdown] Sinal ${signal} recebido. Drenando filas...`);

  await Promise.allSettled([
    stopMaintenanceScheduler(),
    closeEssayPregradeQueue(),
    closeDistributedLockRedis(),
  ]);
  await closePrismaConnection();

  console.log("✅ [Worker Shutdown] Encerrado com segurança.");
  process.exit(0);
}

process.on("SIGTERM", () => {
  void shutdownWorker("SIGTERM");
});
process.on("SIGINT", () => {
  void shutdownWorker("SIGINT");
});

void bootstrapWorker().catch((err) => {
  console.error("❌ [Worker Fatal Error]:", err);
  process.exit(1);
});
