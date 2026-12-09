import { Router } from "express";
import { auth } from "../middlewares/auth.middleware";
import { requireCapability } from "../middlewares/authorization.middleware";
import { commercialService } from "../services/commercial.service";
import { AppError } from "../errors/AppError";

const commercialRoutes = Router();

commercialRoutes.use(auth);

commercialRoutes.put(
  "/schools/:schoolId/plan",
  requireCapability("school.plan.manage"),
  async (req, res) => {
    try {
      const updated = await commercialService.updateSchoolPlanAndFeatures(
        req.user!.id,
        String(req.params.schoolId),
        req.body
      );
      return res.json(updated);
    } catch (error) {
      if (error instanceof AppError) return res.status(error.statusCode).json({ error: error.message });
      return res.status(500).json({ error: "Erro ao atualizar plano da escola." });
    }
  }
);

commercialRoutes.get(
  "/schools/me/overview",
  requireCapability("school.manage"),
  async (req, res) => {
    try {
      if (!req.user!.schoolId) {
        return res.status(400).json({ error: "Instituição não identificada." });
      }
      const overview = await commercialService.getSchoolCommercialOverview(req.user!.schoolId);
      return res.json(overview);
    } catch (error) {
      if (error instanceof AppError) return res.status(error.statusCode).json({ error: error.message });
      return res.status(500).json({ error: "Erro ao consultar uso e limites do plano." });
    }
  }
);

commercialRoutes.post(
  "/schools/:schoolId/support-access",
  requireCapability("support.access.grant"),
  async (req, res) => {
    try {
      const grant = await commercialService.grantSupportAccess(
        { id: req.user!.id, role: req.user!.role, schoolId: req.user!.schoolId },
        String(req.params.schoolId),
        req.body
      );
      return res.status(201).json(grant);
    } catch (error) {
      if (error instanceof AppError) return res.status(error.statusCode).json({ error: error.message });
      return res.status(500).json({ error: "Erro ao conceder acesso temporário de suporte." });
    }
  }
);

commercialRoutes.post(
  "/support-access/:grantId/revoke",
  requireCapability("support.access.grant"),
  async (req, res) => {
    try {
      const revoked = await commercialService.revokeSupportAccess(
        { id: req.user!.id, role: req.user!.role, schoolId: req.user!.schoolId },
        String(req.params.grantId)
      );
      return res.json(revoked);
    } catch (error) {
      if (error instanceof AppError) return res.status(error.statusCode).json({ error: error.message });
      return res.status(500).json({ error: "Erro ao revogar acesso de suporte." });
    }
  }
);

commercialRoutes.get(
  "/schools/:schoolId/support-diagnostic",
  requireCapability("support.access.use"),
  async (req, res) => {
    try {
      const schoolId = String(req.params.schoolId);
      const grant = await commercialService.assertActiveSupportAccess(req.user!.id, schoolId);
      const overview = await commercialService.getSchoolCommercialOverview(schoolId);
      return res.json({ grant, overview });
    } catch (error) {
      if (error instanceof AppError) return res.status(error.statusCode).json({ error: error.message });
      return res.status(500).json({ error: "Erro ao acessar diagnóstico temporário de suporte." });
    }
  }
);

export { commercialRoutes };
