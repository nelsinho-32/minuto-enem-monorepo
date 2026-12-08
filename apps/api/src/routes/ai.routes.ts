import { Router } from "express";
import { Role } from "@prisma/client";
import { aiController } from "../controllers/ai.controller";
import { auth, requireRole } from "../middlewares/auth.middleware";
import { aiRateLimiter } from "../middlewares/rate-limit.middleware";

const aiRoutes = Router();

// Todas as rotas de IA exigem autenticação JWT
aiRoutes.use(auth);

// ============================================================================
// ENDPOINTS DE FINOPS & GOVERNANÇA DE COTAS (LEITURA / GESTÃO)
// ============================================================================

// GET /api/ai/usage/school — Consumo mensal vs. cota, breakdown por agente, latência e taxa de erro (SCHOOL / ADMIN)
aiRoutes.get(
  "/usage/school",
  requireRole([Role.SCHOOL, Role.ADMIN]),
  (req, res) => aiController.getSchoolUsage(req, res)
);

// GET /api/ai/usage/admin — Ranking de consumo e custo estimado por escola para margem B2B (ADMIN)
aiRoutes.get(
  "/usage/admin",
  requireRole([Role.ADMIN]),
  (req, res) => aiController.getAdminUsage(req, res)
);

// GET /api/ai/observability — Latência P50/P95/P99, cache hits/misses, custos e alertas por escola/agente/modelo
aiRoutes.get(
  "/observability",
  requireRole([Role.SCHOOL, Role.ADMIN]),
  (req, res) => aiController.getObservability(req, res)
);

// PATCH /api/ai/usage/admin/schools/:schoolId/quota — Ajuste de plano (ESSENTIAL | PRO) e cotas por escola (ADMIN)
aiRoutes.patch(
  "/usage/admin/schools/:schoolId/quota",
  requireRole([Role.ADMIN]),
  (req, res) => aiController.updateSchoolQuota(req, res)
);

// ============================================================================
// ENDPOINTS DE EXECUÇÃO DE AGENTES (PROTEGIDOS POR RATE-LIMIT DE IA)
// ============================================================================

// POST /api/ai/tutor — Agente Tutor Socrático do Aluno com Tool Calling
aiRoutes.post("/tutor", aiRateLimiter, (req, res) =>
  aiController.askTutor(req, res)
);

// POST /api/ai/classrooms/:id/intervention — Diagnóstico Inteligente e Intervenção Pedagógica da Turma (TEACHER/SCHOOL/ADMIN)
aiRoutes.post(
  "/classrooms/:id/intervention",
  requireRole([Role.TEACHER, Role.SCHOOL, Role.ADMIN]),
  aiRateLimiter,
  (req, res) => aiController.classroomIntervention(req, res)
);

// POST /api/ai/school/weekly-digest — Resumo Semanal Executivo e Rascunho de Aviso para a Escola (SCHOOL/ADMIN)
aiRoutes.post(
  "/school/weekly-digest",
  requireRole([Role.SCHOOL, Role.ADMIN]),
  aiRateLimiter,
  (req, res) => aiController.schoolWeeklyDigest(req, res)
);

export { aiRoutes };
