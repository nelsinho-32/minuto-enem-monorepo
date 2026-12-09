import { z } from "zod";
import { prisma } from "../lib/prisma";
import { AppError } from "../errors/AppError";

export const COMMUNITY_SAFETY_RULES = [
  "Respeite colegas, professores e funcionários: ofensas, assédio ou discriminação não são tolerados.",
  "Não compartilhe dados pessoais sensíveis (telefone, endereço, senhas ou documentos) no chat.",
  "Você pode denunciar mensagens, silenciar conversas ou bloquear contatos a qualquer momento.",
  "Denúncias são encaminhadas para moderação da escola e registradas em auditoria de segurança.",
] as const;

const ReportMessageSchema = z.object({
  reason: z.string().trim().min(3, "Informe o motivo da denúncia.").max(500),
  category: z
    .enum(["HARASSMENT", "SPAM", "INAPPROPRIATE_CONTENT", "PRIVACY_RISK", "OTHER"])
    .default("OTHER"),
});

const BlockUserSchema = z.object({
  targetUserId: z.string().min(1),
  reason: z.string().trim().max(300).optional(),
});

const MuteTargetSchema = z.object({
  roomId: z.string().optional(),
  targetUserId: z.string().optional(),
  durationMinutes: z.number().int().min(5).max(30 * 24 * 60).default(24 * 60),
});

export class ChatModerationService {
  getSafetyRules() {
    return {
      version: "2026-12",
      audience: "ESTUDANTES_E_ADOLESCENTES",
      rules: COMMUNITY_SAFETY_RULES,
    };
  }

  async reportMessage(
    actor: { id: string; role: string; schoolId?: string | null },
    messageId: string,
    rawInput: unknown
  ) {
    const parsed = ReportMessageSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || "Denúncia inválida.", 400);
    }

    const message = await prisma.chatMessage.findUnique({
      where: { id: messageId },
      select: { id: true, roomId: true, senderId: true },
    });
    if (!message) {
      throw new AppError("Mensagem não encontrada para denúncia.", 404);
    }

    const log = await prisma.auditLog.create({
      data: {
        schoolId: actor.schoolId ?? null,
        actorId: actor.id,
        actorName: actor.role,
        action: "CHAT_MESSAGE_REPORTED",
        targetType: "ChatMessage",
        targetId: message.id,
        details: {
          roomId: message.roomId,
          reportedSenderId: message.senderId,
          category: parsed.data.category,
          reason: parsed.data.reason,
          result: "QUEUED_FOR_MODERATION",
        },
      },
    });

    return {
      reportId: log.id,
      status: "QUEUED_FOR_MODERATION",
      message: "Denúncia registrada com segurança e encaminhada para revisão da equipe escolar.",
    };
  }

  async blockUser(
    actor: { id: string; role: string; schoolId?: string | null },
    rawInput: unknown
  ) {
    const parsed = BlockUserSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || "Usuário inválido para bloqueio.", 400);
    }
    if (parsed.data.targetUserId === actor.id) {
      throw new AppError("Você não pode bloquear sua própria conta.", 400);
    }

    const log = await prisma.auditLog.create({
      data: {
        schoolId: actor.schoolId ?? null,
        actorId: actor.id,
        actorName: actor.role,
        action: "CHAT_USER_BLOCKED",
        targetType: "User",
        targetId: parsed.data.targetUserId,
        details: {
          reason: parsed.data.reason || null,
          result: "BLOCKED",
        },
      },
    });

    return {
      auditId: log.id,
      blockedUserId: parsed.data.targetUserId,
      status: "BLOCKED",
    };
  }

  async muteTarget(
    actor: { id: string; role: string; schoolId?: string | null },
    rawInput: unknown
  ) {
    const parsed = MuteTargetSchema.safeParse(rawInput);
    if (!parsed.success || (!parsed.data.roomId && !parsed.data.targetUserId)) {
      throw new AppError("Informe uma sala ou usuário para silenciar.", 400);
    }

    const mutedUntil = new Date(Date.now() + parsed.data.durationMinutes * 60_000);
    const log = await prisma.auditLog.create({
      data: {
        schoolId: actor.schoolId ?? null,
        actorId: actor.id,
        actorName: actor.role,
        action: "CHAT_TARGET_MUTED",
        targetType: parsed.data.roomId ? "ChatRoom" : "User",
        targetId: parsed.data.roomId || parsed.data.targetUserId!,
        details: {
          durationMinutes: parsed.data.durationMinutes,
          mutedUntil: mutedUntil.toISOString(),
          result: "MUTED",
        },
      },
    });

    return {
      auditId: log.id,
      mutedUntil: mutedUntil.toISOString(),
      status: "MUTED",
    };
  }
}

export const chatModerationService = new ChatModerationService();
