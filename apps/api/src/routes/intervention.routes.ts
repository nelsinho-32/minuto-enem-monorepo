import { Router } from "express";
import { auth } from "../middlewares/auth.middleware";
import { requireCapability } from "../middlewares/authorization.middleware";
import { interventionService } from "../services/intervention.service";
import { AppError } from "../errors/AppError";

const interventionRoutes = Router();

interventionRoutes.use(auth);
interventionRoutes.use(requireCapability("intervention.manage"));

interventionRoutes.get("/", async (req, res) => {
  try {
    const items = await interventionService.listCases(
      { id: req.user!.id, role: req.user!.role, schoolId: req.user!.schoolId },
      typeof req.query.status === "string" ? req.query.status : undefined
    );
    return res.json({ items });
  } catch (error) {
    if (error instanceof AppError) return res.status(error.statusCode).json({ error: error.message });
    return res.status(500).json({ error: "Erro ao listar casos de intervenção." });
  }
});

interventionRoutes.post("/", async (req, res) => {
  try {
    const created = await interventionService.createCase(
      { id: req.user!.id, role: req.user!.role, schoolId: req.user!.schoolId },
      req.body
    );
    return res.status(201).json(created);
  } catch (error) {
    if (error instanceof AppError) return res.status(error.statusCode).json({ error: error.message });
    return res.status(500).json({ error: "Erro ao criar caso de intervenção." });
  }
});

interventionRoutes.patch("/:caseId", async (req, res) => {
  try {
    const updated = await interventionService.updateCase(
      { id: req.user!.id, role: req.user!.role, schoolId: req.user!.schoolId },
      String(req.params.caseId),
      req.body
    );
    return res.json(updated);
  } catch (error) {
    if (error instanceof AppError) return res.status(error.statusCode).json({ error: error.message });
    return res.status(500).json({ error: "Erro ao atualizar caso de intervenção." });
  }
});

interventionRoutes.post("/:caseId/notes", async (req, res) => {
  try {
    const note = await interventionService.addNote(
      { id: req.user!.id, role: req.user!.role, schoolId: req.user!.schoolId },
      String(req.params.caseId),
      req.body
    );
    return res.status(201).json(note);
  } catch (error) {
    if (error instanceof AppError) return res.status(error.statusCode).json({ error: error.message });
    return res.status(500).json({ error: "Erro ao registrar histórico de acompanhamento." });
  }
});

export { interventionRoutes };
