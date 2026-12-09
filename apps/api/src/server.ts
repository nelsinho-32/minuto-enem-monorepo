import {
  initSentry,
  sentryRequestHandler,
  sentryErrorHandler,
  Sentry,
} from "./sentry";

// Inicializa a instrumentação do Sentry e profiling o mais cedo possível
initSentry();

import express from "express";
import http from "http";
import cors from "cors";
import path from "path";
import fs from "fs";
import os from "os";
import { Server as SocketIOServer } from "socket.io";
import "dotenv/config";
import { assertSecurityConfiguration } from "./config/security";

// Valida segredos e política de CORS antes de subir a API (bloqueia boot inseguro em produção)
assertSecurityConfiguration();
import { prisma, closePrismaConnection } from "./lib/prisma";
import { closeDistributedLockRedis } from "./lib/distributed-lock";
import { streakRoutes } from "./routes/streak.routes";
import { authRoutes } from "./routes/auth.routes";
import { adminSchoolRoutes } from "./routes/admin-school.routes";
import { schoolRoutes } from "./routes/school.routes";
import { classroomRoutes } from "./routes/classroom.routes";
import { questionRoutes } from "./routes/question.routes";
import { searchRoutes } from "./routes/search.routes";
import { noteRoutes } from "./routes/note.routes";
import { trailRoutes } from "./routes/trail.routes";
import { taskRoutes } from "./routes/task.routes";
import { spacedRepetitionRoutes } from "./routes/spaced-repetition.routes";
import { reviewRoutes } from "./routes/review.routes";
import { syncRoutes } from "./routes/sync.routes";
import { announcementRoutes } from "./routes/announcement.routes";
import { essayRoutes } from "./routes/essay.routes";
import { chatRoutes } from "./routes/chat.routes";
import { notificationRoutes } from "./routes/notification.routes";
import { studyPlanRoutes } from "./routes/study-plan.routes";
import { teacherBankRoutes } from "./routes/teacher-bank.routes";
import { institutionalExamRoutes } from "./routes/institutional-exam.routes";
import { aiRoutes } from "./routes/ai.routes";
import { privacyRoutes } from "./routes/privacy.routes";
import { interventionRoutes } from "./routes/intervention.routes";
import { guardianRoutes } from "./routes/guardian.routes";
import { commercialRoutes } from "./routes/commercial.routes";
import { adminContentRoutes } from "./routes/admin-content.routes";
import { contentCatalogRoutes } from "./routes/content-catalog.routes";
import { getActiveStorageProviderName } from "./services/storage.service";
import { realtimeNotificationService } from "./services/realtime-notification.service";
import { setupDuelWebSocket } from "./websocket/duel.socket";
import { closeEssayPregradeQueue } from "./queues/essay-pregrade.queue";
import {
  startMaintenanceScheduler,
  stopMaintenanceScheduler,
} from "./queues/maintenance.queue";
import { setupChatWebSocket } from "./websocket/chat.socket";
import { socketAuthMiddleware } from "./websocket/socket-auth.middleware";
import { apiGeneralRateLimiter } from "./middlewares/rate-limit.middleware";
import { requestContextMiddleware } from "./middlewares/request-context.middleware";
import { globalErrorHandler } from "./middlewares/error-handler.middleware";

// 1. Configuração de CORS flexível (múltiplas origens separadas por vírgula e curingas de túnel/subdomínio)
function buildCorsOriginValidator():
  | string
  | ((origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => void) {
  const rawCors = (process.env.CORS_ORIGIN || "*").trim();
  if (!rawCors || rawCors === "*") {
    return "*";
  }

  const allowedPatterns = rawCors
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  return (origin, callback) => {
    // Permite clientes nativos (Expo Go / iOS / Android / curl) sem header Origin
    if (!origin) {
      return callback(null, true);
    }

    const isAllowed = allowedPatterns.some((pattern) => {
      if (pattern === "*") return true;
      if (pattern.startsWith("*.")) {
        const suffix = pattern.slice(1).toLowerCase();
        try {
          const parsed = new URL(origin);
          return parsed.hostname.toLowerCase().endsWith(suffix);
        } catch {
          return origin.toLowerCase().endsWith(suffix);
        }
      }
      return origin.replace(/\/+$/, "") === pattern.replace(/\/+$/, "");
    });

    if (isAllowed) {
      return callback(null, true);
    }

    // Em desenvolvimento, libera localhost automaticamente
    if (
      process.env.NODE_ENV !== "production" &&
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
    ) {
      return callback(null, true);
    }

    return callback(new Error(`Origem CORS não autorizada: ${origin}`), false);
  };
}

// 2. Configuração do Servidor HTTP, Express, CORS e WebSocket (Socket.io)
export const app = express();
app.set(
  "trust proxy",
  process.env.TRUST_PROXY !== undefined
    ? Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY === "true"
    : 1
);
export const httpServer = http.createServer(app);
const corsOriginConfig = buildCorsOriginValidator();

export const io = new SocketIOServer(httpServer, {
  cors: {
    origin: corsOriginConfig,
    methods: ["GET", "POST"],
  },
});

// Middleware único de autenticação JWT para todas as conexões WebSocket (Chat + Duelo)
io.use(socketAuthMiddleware);
realtimeNotificationService.registerSocketServer(io);
setupDuelWebSocket(io);
setupChatWebSocket(io);

app.use(
  cors({
    origin: corsOriginConfig,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Request-Id", "X-Refresh-Token"],
    exposedHeaders: ["X-Request-Id"],
  })
);
app.use(requestContextMiddleware);
app.use(express.json({ limit: process.env.JSON_BODY_LIMIT || "2mb" }));

// Middleware de rastreamento de requisições e escopo do Sentry
app.use(sentryRequestHandler);

// Proteção geral de Rate Limiting (ignora mídias estáticas e /health)
app.use(apiGeneralRateLimiter);

// Servir arquivos estáticos da pasta de uploads (PDFs e documentos didáticos)
const uploadsDir = path.resolve(process.cwd(), "uploads");
const pdfsDir = path.join(uploadsDir, "pdfs");
if (!fs.existsSync(pdfsDir)) {
  fs.mkdirSync(pdfsDir, { recursive: true });
}
const essaysDir = path.join(uploadsDir, "essays");
if (!fs.existsSync(essaysDir)) {
  fs.mkdirSync(essaysDir, { recursive: true });
}
app.use("/uploads", express.static(uploadsDir));
app.use("/api/uploads", express.static(uploadsDir));

// Servir imagens locais oficiais das provas do ENEM (2009–2023)
const enemMediaCandidates = [
  path.resolve(process.cwd(), "questoes/enem-api/public"),
  path.resolve(process.cwd(), "../../questoes/enem-api/public"),
  path.resolve(__dirname, "../../../questoes/enem-api/public"),
];
const enemMediaDir = enemMediaCandidates.find((p) => fs.existsSync(p));
if (enemMediaDir) {
  app.use("/enem-media", express.static(enemMediaDir));
  app.use("/api/enem-media", express.static(enemMediaDir));
}

// Log de requisições para facilitar o diagnóstico de rotas chamadas pelo frontend
app.use((req, _res, next) => {
  console.log(
    `➡️ [${new Date().toLocaleTimeString()}] [${req.method}] ${req.originalUrl} - IP: ${req.ip}`
  );
  next();
});

// ==========================================
// ROTAS DA NOSSA API
// ==========================================

// Rota de Teste e Healthcheck completo de Infraestrutura
app.get("/", (req, res) => {
  res.send("API do App do ENEM rodando perfeitamente! 🚀");
});

const healthCheckHandler = async (_req: express.Request, res: express.Response) => {
  let dbStatus: "ok" | "error" = "ok";
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    dbStatus = "error";
  }

  return res.status(dbStatus === "ok" ? 200 : 503).json({
    status: dbStatus === "ok" ? "ok" : "degraded",
    uptimeSeconds: Math.round(process.uptime()),
    database: dbStatus,
    storageProvider: getActiveStorageProviderName(),
    rateLimitEnabled: process.env.DISABLE_RATE_LIMIT !== "true",
    websocketAuth: true,
    lanUrl: `http://${getLocalIpAddress()}:${PORT}`,
    timestamp: new Date().toISOString(),
  });
};
app.get("/health", healthCheckHandler);
app.get("/api/health", healthCheckHandler);

// Catálogo de Matérias, Aulas, Push Tokens e Cursos SISU
app.use("/", contentCatalogRoutes);

// Rotas de Autenticação (suporta /, /auth, /api e /api/auth), Salas, Questões e Ofensiva (Streak)
app.use("/", authRoutes);
app.use("/auth", authRoutes);
app.use("/api", authRoutes);
app.use("/api/auth", authRoutes);
app.use("/admin", adminSchoolRoutes);
app.use("/api/admin", adminSchoolRoutes);
app.use("/admin/content", adminContentRoutes);
app.use("/api/admin/content", adminContentRoutes);
app.use("/schools", schoolRoutes);
app.use("/api/schools", schoolRoutes);
app.use("/classrooms", classroomRoutes);
app.use("/api/classrooms", classroomRoutes);
app.use("/classes", classroomRoutes);
app.use("/api/classes", classroomRoutes);
app.use("/questions", questionRoutes);
app.use("/api/questions", questionRoutes);
app.use("/search", searchRoutes);
app.use("/api/search", searchRoutes);
app.use("/notes", noteRoutes);
app.use("/api/notes", noteRoutes);
app.use("/trails", trailRoutes);
app.use("/api/trails", trailRoutes);
app.use("/tasks", taskRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/spaced-repetition", spacedRepetitionRoutes);
app.use("/api/spaced-repetition", spacedRepetitionRoutes);
app.use("/reviews", reviewRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/flashcards", spacedRepetitionRoutes);
app.use("/api/flashcards", spacedRepetitionRoutes);
app.use("/streak", streakRoutes);
app.use("/api/streak", streakRoutes);
app.use("/sync", syncRoutes);
app.use("/api/sync", syncRoutes);
app.use("/announcements", announcementRoutes);
app.use("/api/announcements", announcementRoutes);
app.use("/essays", essayRoutes);
app.use("/api/essays", essayRoutes);
app.use("/chat", chatRoutes);
app.use("/api/chat", chatRoutes);
app.use("/notifications", notificationRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/study-plan", studyPlanRoutes);
app.use("/api/study-plan", studyPlanRoutes);
app.use("/teacher-bank", teacherBankRoutes);
app.use("/api/teacher-bank", teacherBankRoutes);
app.use("/institutional-exams", institutionalExamRoutes);
app.use("/api/institutional-exams", institutionalExamRoutes);
app.use("/ai", aiRoutes);
app.use("/api/ai", aiRoutes);
app.use("/privacy", privacyRoutes);
app.use("/api/privacy", privacyRoutes);
app.use("/interventions", interventionRoutes);
app.use("/api/interventions", interventionRoutes);
app.use("/guardian", guardianRoutes);
app.use("/api/guardian", guardianRoutes);
app.use("/commercial", commercialRoutes);
app.use("/api/commercial", commercialRoutes);
app.use("/stats", questionRoutes);
app.use("/api/stats", questionRoutes);

// ==========================================
// OBSERVABILIDADE E TRATAMENTO DE ERROS (SENTRY)
// ==========================================
// Configura o middleware de captura de erros do Sentry (deve vir após todas as rotas)
Sentry.setupExpressErrorHandler(app);
app.use(sentryErrorHandler);

// Middleware padronizado final para respostas de erro JSON ({ code, message, error, details, requestId })
app.use(globalErrorHandler);

// ==========================================
// INICIALIZAÇÃO DO SERVIDOR
// ==========================================
const PORT = Number(process.env.PORT) || 3333;
const HOST = "0.0.0.0";

function getLocalIpAddress(): string {
  const interfaces = os.networkInterfaces();
  const candidates: Array<{ address: string; score: number }> = [];

  for (const [name, list] of Object.entries(interfaces)) {
    const lower = name.toLowerCase();
    const isVirtual =
      lower.includes("vethernet") ||
      lower.includes("docker") ||
      lower.includes("wsl") ||
      lower.includes("vmware") ||
      lower.includes("virtualbox") ||
      lower.includes("hyper-v") ||
      lower.includes("tailscale");

    for (const iface of list || []) {
      if (
        iface.family === "IPv4" &&
        !iface.internal &&
        !iface.address.startsWith("169.254.")
      ) {
        let score = 0;
        if (lower.includes("wi-fi") || lower.includes("wifi") || lower.includes("wlan")) {
          score += 50;
        } else if (lower.includes("ethernet") || lower.includes("en0")) {
          score += 40;
        }
        if (isVirtual) score -= 100;
        if (iface.address.startsWith("192.168.")) score += 20;
        else if (iface.address.startsWith("10.")) score += 15;
        else if (iface.address.startsWith("172.")) score -= 10;

        candidates.push({ address: iface.address, score });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.address || "localhost";
}

let isShuttingDown = false;

export async function gracefulShutdown(signal: string): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`\n🛑 [Graceful Shutdown] Sinal ${signal} recebido. Encerrando recursos...`);

  const forceExitTimer = setTimeout(() => {
    console.error("⚠️ [Graceful Shutdown] Timeout atingido. Forçando encerramento.");
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  await new Promise<void>((resolve) => {
    io.close(() => resolve());
  }).catch(() => {});

  if (httpServer.listening) {
    await new Promise<void>((resolve) => {
      httpServer.close(() => resolve());
    }).catch(() => {});
  }

  await Promise.allSettled([
    stopMaintenanceScheduler(),
    closeEssayPregradeQueue(),
    closeDistributedLockRedis(),
  ]);

  await closePrismaConnection();
  clearTimeout(forceExitTimer);
  console.log("✅ [Graceful Shutdown] HTTP, WebSocket, filas e banco encerrados.");
}

if (process.env.VITEST !== "true") {
  const runEmbeddedWorkers = process.env.RUN_EMBEDDED_WORKERS !== "false";

  void startMaintenanceScheduler({
    runScheduler: true,
    runWorker: runEmbeddedWorkers,
  }).catch((err) => {
    console.error("[MaintenanceScheduler Init Error]:", err);
  });

  httpServer.listen(PORT, HOST, () => {
    const localIp = getLocalIpAddress();
    console.log(`🚀 API e WebSocket (Socket.io) rodando localmente em: http://localhost:${PORT}`);
    console.log(`📱 API na rede Wi-Fi (Expo/Celular): http://${localIp}:${PORT}`);
    console.log(
      `📦 Storage ativo: ${getActiveStorageProviderName().toUpperCase()} | Rate Limit: ${process.env.DISABLE_RATE_LIMIT === "true" ? "OFF" : "ON"} | Embedded Workers: ${runEmbeddedWorkers ? "ON" : "OFF (use dist/worker.js)"}`
    );
    console.log(`🩺 Healthcheck: http://${localIp}:${PORT}/health`);
  });

  process.on("SIGTERM", () => {
    void gracefulShutdown("SIGTERM").then(() => process.exit(0));
  });
  process.on("SIGINT", () => {
    void gracefulShutdown("SIGINT").then(() => process.exit(0));
  });
}
