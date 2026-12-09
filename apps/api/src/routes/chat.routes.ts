import { Router } from "express";
import { chatController } from "../controllers/chat.controller";
import { chatModerationService } from "../services/chat-moderation.service";
import { auth } from "../middlewares/auth.middleware";
import { chatWriteRateLimiter } from "../middlewares/rate-limit.middleware";
import { AppError } from "../errors/AppError";

const chatRoutes = Router();

// Todas as rotas de chat entre usuários exigem autenticação
chatRoutes.use(auth);

chatRoutes.get("/rooms", (req, res) => chatController.listRooms(req, res));
chatRoutes.get("/users", (req, res) => chatController.searchUsers(req, res));
chatRoutes.post("/direct", chatWriteRateLimiter, (req, res) =>
  chatController.createDirectRoom(req, res)
);
chatRoutes.get("/rooms/:roomId/messages", (req, res) =>
  chatController.getMessages(req, res)
);
chatRoutes.post("/rooms/:roomId/messages", chatWriteRateLimiter, (req, res) =>
  chatController.sendMessage(req, res)
);
chatRoutes.post("/messages/:messageId/like", chatWriteRateLimiter, (req, res) =>
  chatController.toggleLike(req, res)
);

// Regras de convivência, denúncia, bloqueio e silenciamento (proteção para adolescentes)
chatRoutes.get("/safety-rules", (_req, res) => {
  return res.json(chatModerationService.getSafetyRules());
});

chatRoutes.post("/messages/:messageId/report", chatWriteRateLimiter, async (req, res) => {
  try {
    const result = await chatModerationService.reportMessage(
      { id: req.user!.id, role: req.user!.role, schoolId: req.user!.schoolId },
      String(req.params.messageId),
      req.body
    );
    return res.status(201).json(result);
  } catch (error) {
    if (error instanceof AppError) return res.status(error.statusCode).json({ error: error.message });
    return res.status(500).json({ error: "Erro ao registrar denúncia." });
  }
});

chatRoutes.post("/moderation/block", chatWriteRateLimiter, async (req, res) => {
  try {
    const result = await chatModerationService.blockUser(
      { id: req.user!.id, role: req.user!.role, schoolId: req.user!.schoolId },
      req.body
    );
    return res.status(200).json(result);
  } catch (error) {
    if (error instanceof AppError) return res.status(error.statusCode).json({ error: error.message });
    return res.status(500).json({ error: "Erro ao bloquear usuário." });
  }
});

chatRoutes.post("/moderation/mute", chatWriteRateLimiter, async (req, res) => {
  try {
    const result = await chatModerationService.muteTarget(
      { id: req.user!.id, role: req.user!.role, schoolId: req.user!.schoolId },
      req.body
    );
    return res.status(200).json(result);
  } catch (error) {
    if (error instanceof AppError) return res.status(error.statusCode).json({ error: error.message });
    return res.status(500).json({ error: "Erro ao silenciar conversa." });
  }
});

export { chatRoutes };
