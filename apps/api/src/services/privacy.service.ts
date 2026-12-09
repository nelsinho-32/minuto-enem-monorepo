import crypto from "node:crypto";
import bcrypt from "bcrypt";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { AppError } from "../errors/AppError";
import { invalidateUserSessionsCache } from "../middlewares/auth.middleware";

export const DATA_RETENTION_POLICY = {
  version: "2026-12",
  categories: {
    studentProfile: {
      retention: "Enquanto conta ativa; após solicitação de exclusão, dados pessoais identificáveis são anonimizados imediatamente.",
      legalBasis: "Execução de contrato educacional / Consentimento (LGPD Art. 7º I e V; Art. 14 para menores).",
    },
    academicRecordsAndEssays: {
      retention: "5 anos (preservação de histórico escolar e entregas avaliativas vinculadas à escola, de forma anonimizada após exclusão da conta).",
      legalBasis: "Cumprimento de obrigação legal/regulatória educacional (LGPD Art. 7º II).",
    },
    auditLogs: {
      retention: "5 anos (imutável para rastreabilidade de segurança, transferências, concessões de papel e correções).",
      legalBasis: "Legítimo interesse e segurança da informação (LGPD Art. 7º IX).",
    },
    temporaryUploadsAndAiLogs: {
      retention: "Arquivos órfãos removidos em até 24h; telemetria de IA retida por 180 dias sem dados sensíveis desnecessários.",
      legalBasis: "Governança FinOps e minimização de dados (LGPD Art. 6º III).",
    },
  },
} as const;

const RecordConsentSchema = z.object({
  purpose: z.string().trim().min(5, "Informe a finalidade do consentimento.").max(500),
  isMinor: z.boolean().default(false),
  guardianConsentConfirmed: z.boolean().optional(),
});

const DeleteAccountSchema = z.object({
  reason: z.string().trim().max(500).optional(),
  confirmDeletion: z.boolean().refine((val) => val === true, {
    message: "Confirme explicitamente a solicitação de exclusão/anonimização.",
  }),
});

export class PrivacyService {
  getRetentionPolicy() {
    return DATA_RETENTION_POLICY;
  }

  /**
   * Registra consentimento LGPD e, quando aplicável, consentimento de responsável para menor (Art. 14 LGPD).
   */
  async recordConsent(userId: string, rawInput: unknown) {
    const parsed = RecordConsentSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new AppError(
        parsed.error.issues[0]?.message || "Dados de consentimento inválidos.",
        400
      );
    }

    const { purpose, isMinor, guardianConsentConfirmed } = parsed.data;
    if (isMinor && !guardianConsentConfirmed) {
      throw new AppError(
        "Para estudantes menores de idade, é obrigatório confirmar o consentimento do responsável legal (Art. 14 da LGPD).",
        400
      );
    }

    const now = new Date();
    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        lgpdConsentAt: now,
        lgpdConsentPurpose: purpose,
        isMinor,
        guardianConsentAt: isMinor ? now : null,
      },
      select: {
        id: true,
        schoolId: true,
        lgpdConsentAt: true,
        lgpdConsentPurpose: true,
        isMinor: true,
        guardianConsentAt: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        schoolId: updated.schoolId,
        actorId: userId,
        actorName: "Titular dos Dados",
        action: "LGPD_CONSENT_RECORDED",
        targetType: "User",
        targetId: userId,
        details: {
          purpose,
          isMinor,
          guardianConsentAt: updated.guardianConsentAt,
          result: "SUCCESS",
        },
      },
    });

    return updated;
  }

  /**
   * Gera exportação estruturada e legível dos dados pessoais e acadêmicos do usuário autenticado.
   */
  async exportUserData(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        schoolId: true,
        isActive: true,
        xp: true,
        currentStreak: true,
        longestStreak: true,
        lgpdConsentAt: true,
        lgpdConsentPurpose: true,
        isMinor: true,
        guardianConsentAt: true,
        anonymizedAt: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw new AppError("Usuário não encontrado para exportação.", 404);
    }

    const [
      enrollments,
      taskSubmissions,
      essays,
      notes,
      questionAttemptsCount,
      notificationsCount,
    ] = await Promise.all([
      prisma.classroom.findMany({
        where: { students: { some: { id: userId } } },
        select: { id: true, name: true, code: true, schoolId: true },
      }),
      prisma.taskSubmission.findMany({
        where: { studentId: userId },
        select: {
          id: true,
          taskId: true,
          score: true,
          correctCount: true,
          totalQuestions: true,
          status: true,
          updatedAt: true,
        },
        orderBy: { updatedAt: "desc" },
      }),
      prisma.essaySubmission.findMany({
        where: { studentId: userId },
        select: {
          id: true,
          taskId: true,
          finalScore: true,
          createdAt: true,
          correctedAt: true,
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.note.findMany({
        where: { userId },
        select: {
          id: true,
          title: true,
          content: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.questionAttempt.count({ where: { userId } }),
      prisma.notification.count({ where: { userId } }),
    ]);

    await prisma.auditLog.create({
      data: {
        schoolId: user.schoolId,
        actorId: userId,
        actorName: user.name,
        action: "LGPD_DATA_EXPORTED",
        targetType: "User",
        targetId: userId,
        details: {
          exportedAt: new Date().toISOString(),
          taskSubmissionsCount: taskSubmissions.length,
          essaysCount: essays.length,
          notesCount: notes.length,
          result: "SUCCESS",
        },
      },
    });

    return {
      exportedAt: new Date().toISOString(),
      retentionPolicy: DATA_RETENTION_POLICY,
      profile: user,
      enrollments,
      taskSubmissions,
      essays,
      studyNotes: notes,
      activitySummary: {
        questionAttemptsCount,
        notificationsCount,
      },
    };
  }

  /**
   * Exclusão/Anonimização compatível com retenção acadêmica:
   * - Remove dados pessoais não sujeitos à retenção legal (notas de estudo, tokens, notificações, push).
   * - Anonimiza nome, e-mail e senha do usuário e revoga todas as sessões ativas.
   * - Preserva entregas acadêmicas, redações e logs de auditoria sob ID anonimizado conforme política de retenção.
   */
  async deleteOrAnonymizeAccount(userId: string, rawInput: unknown) {
    const parsed = DeleteAccountSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new AppError(
        parsed.error.issues[0]?.message || "Confirmação de exclusão inválida.",
        400
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        schoolId: true,
        role: true,
        tokenVersion: true,
        anonymizedAt: true,
      },
    });

    if (!user) {
      throw new AppError("Usuário não encontrado.", 404);
    }

    if (user.anonymizedAt) {
      throw new AppError("Esta conta já foi anonimizada.", 409);
    }

    const anonymizedEmail = `anonymized_${user.id}_${crypto.randomBytes(4).toString("hex")}@deleted.local`;
    const randomPasswordHash = await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 10);
    const now = new Date();

    const updated = await prisma.$transaction(async (tx) => {
      await tx.note.deleteMany({ where: { userId } });
      await tx.authToken.deleteMany({ where: { userId } });
      await tx.pushToken.deleteMany({ where: { userId } });
      await tx.notification.deleteMany({ where: { userId } });

      const updatedUser = await tx.user.update({
        where: { id: userId },
        data: {
          name: "Usuário Anonimizado",
          email: anonymizedEmail,
          password: randomPasswordHash,
          isActive: false,
          anonymizedAt: now,
          tokenVersion: { increment: 1 },
          targetCourse: null,
          targetInstitution: null,
        },
        select: {
          id: true,
          isActive: true,
          anonymizedAt: true,
          tokenVersion: true,
        },
      });

      await tx.auditLog.create({
        data: {
          schoolId: user.schoolId,
          actorId: userId,
          actorName: "Titular dos Dados",
          action: "LGPD_ACCOUNT_ANONYMIZED",
          targetType: "User",
          targetId: userId,
          details: {
            reason: parsed.data.reason || "Solicitação do titular (LGPD)",
            preservedAcademicRecords: true,
            deletedPersonalTables: ["StudyNote", "AuthToken", "PushSubscription", "Notification"],
            result: "SUCCESS",
          },
        },
      });

      return updatedUser;
    });

    invalidateUserSessionsCache(userId, {
      isActive: false,
      tokenVersion: updated.tokenVersion,
    });

    return {
      status: "ANONYMIZED",
      userId: updated.id,
      anonymizedAt: updated.anonymizedAt,
      preservedAcademicRecords: true,
      message:
        "Dados pessoais removidos/anonimizados e sessões revogadas. Registros acadêmicos vinculados à instituição permanecem preservados de forma anonimizada conforme a política de retenção.",
    };
  }
}

export const privacyService = new PrivacyService();
