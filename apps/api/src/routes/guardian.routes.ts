import { Router } from "express";
import { auth } from "../middlewares/auth.middleware";
import { requireCapability } from "../middlewares/authorization.middleware";
import { guardianService } from "../services/guardian.service";
import { AppError } from "../errors/AppError";

const guardianRoutes = Router();

guardianRoutes.use(auth);

guardianRoutes.post(
  "/links",
  requireCapability("school.users.manage"),
  async (req, res) => {
    try {
      const link = await guardianService.createLink(
        { id: req.user!.id, role: req.user!.role, schoolId: req.user!.schoolId },
        req.body
      );
      return res.status(201).json(link);
    } catch (error) {
      if (error instanceof AppError) return res.status(error.statusCode).json({ error: error.message });
      return res.status(500).json({ error: "Erro ao criar vínculo de responsável." });
    }
  }
);

guardianRoutes.post(
  "/links/:linkId/revoke",
  requireCapability("school.users.manage"),
  async (req, res) => {
    try {
      const revoked = await guardianService.revokeLink(
        { id: req.user!.id, role: req.user!.role, schoolId: req.user!.schoolId },
        String(req.params.linkId),
        req.body
      );
      return res.json(revoked);
    } catch (error) {
      if (error instanceof AppError) return res.status(error.statusCode).json({ error: error.message });
      return res.status(500).json({ error: "Erro ao revogar vínculo de responsável." });
    }
  }
);

guardianRoutes.get(
  "/students/:studentId/summary",
  requireCapability("guardian.student.read"),
  async (req, res) => {
    try {
      const summary = await guardianService.getAuthorizedStudentSummary(
        req.user!.id,
        String(req.params.studentId)
      );
      return res.json(summary);
    } catch (error) {
      if (error instanceof AppError) return res.status(error.statusCode).json({ error: error.message });
      return res.status(500).json({ error: "Erro ao consultar resumo do estudante." });
    }
  }
);

export { guardianRoutes };
