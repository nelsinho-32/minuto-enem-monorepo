import { Router } from "express";
import { auth } from "../middlewares/auth.middleware";
import { requireCapability } from "../middlewares/authorization.middleware";
import { privacyService } from "../services/privacy.service";
import { AppError } from "../errors/AppError";

const privacyRoutes = Router();

privacyRoutes.get("/policy", (_req, res) => {
  return res.json(privacyService.getRetentionPolicy());
});

privacyRoutes.post(
  "/consent",
  auth,
  requireCapability("privacy.self.manage"),
  async (req, res) => {
    try {
      const result = await privacyService.recordConsent(req.user!.id, req.body);
      return res.json(result);
    } catch (error) {
      if (error instanceof AppError) {
        return res.status(error.statusCode).json({ error: error.message });
      }
      return res.status(500).json({ error: "Erro ao registrar consentimento LGPD." });
    }
  }
);

privacyRoutes.get(
  "/export",
  auth,
  requireCapability("privacy.self.manage"),
  async (req, res) => {
    try {
      const data = await privacyService.exportUserData(req.user!.id);
      return res.json(data);
    } catch (error) {
      if (error instanceof AppError) {
        return res.status(error.statusCode).json({ error: error.message });
      }
      return res.status(500).json({ error: "Erro ao exportar dados do usuário." });
    }
  }
);

privacyRoutes.post(
  "/delete-account",
  auth,
  requireCapability("privacy.self.manage"),
  async (req, res) => {
    try {
      const result = await privacyService.deleteOrAnonymizeAccount(req.user!.id, req.body);
      return res.json(result);
    } catch (error) {
      if (error instanceof AppError) {
        return res.status(error.statusCode).json({ error: error.message });
      }
      return res.status(500).json({ error: "Erro ao processar exclusão/anonimização da conta." });
    }
  }
);

export { privacyRoutes };
