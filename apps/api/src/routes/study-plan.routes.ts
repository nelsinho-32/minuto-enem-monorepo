import { Router } from "express";
import { auth } from "../middlewares/auth.middleware";
import { studyPlanController } from "../controllers/study-plan.controller";
import { studyPlanService } from "../services/study-plan.service";
import { AppError } from "../errors/AppError";

const studyPlanRoutes = Router();

studyPlanRoutes.use(auth);

studyPlanRoutes.get("/", (req, res) => studyPlanController.getCurrentWeek(req, res));
studyPlanRoutes.post("/generate", (req, res) => studyPlanController.generate(req, res));
studyPlanRoutes.patch("/:id/toggle", (req, res) => studyPlanController.toggleItem(req, res));
studyPlanRoutes.patch("/:id/reschedule", async (req, res) => {
  try {
    const dayOfWeek = Number(req.body?.dayOfWeek);
    if (!Number.isFinite(dayOfWeek) || dayOfWeek < 1 || dayOfWeek > 7) {
      return res.status(400).json({ error: "Informe um dia da semana válido (1 a 7)." });
    }
    const result = await studyPlanService.reschedulePlanItem(
      String(req.params.id),
      req.user!.id,
      dayOfWeek
    );
    return res.json(result);
  } catch (error) {
    if (error instanceof AppError) return res.status(error.statusCode).json({ error: error.message });
    return res.status(500).json({ error: "Erro ao reagendar atividade do plano." });
  }
});

// Metas diárias/semanais personalizadas e relatório de tempo/rendimento
studyPlanRoutes.post("/focus-session", (req, res) =>
  studyPlanController.recordFocusSession(req, res)
);
studyPlanRoutes.patch("/goals", (req, res) => studyPlanController.updateGoals(req, res));
studyPlanRoutes.get("/time-report", (req, res) => studyPlanController.getTimeReport(req, res));

// Plano de estudos explicável por domínio de habilidades (Pontos Fortes, Lacunas, Próximos Passos e Histórico)
studyPlanRoutes.get("/skill-mastery", async (req, res) => {
  try {
    const result = await studyPlanService.getSkillMasteryDiagnostic(
      { id: req.user!.id, role: req.user!.role, schoolId: req.user!.schoolId },
      typeof req.query.studentId === "string" ? req.query.studentId : undefined
    );
    return res.json(result);
  } catch (error) {
    if (error instanceof AppError) return res.status(error.statusCode).json({ error: error.message });
    return res.status(500).json({ error: "Erro ao gerar diagnóstico de habilidades." });
  }
});

export { studyPlanRoutes };
