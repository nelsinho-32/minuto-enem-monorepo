import { AiPlanTier, Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { AppError } from "../errors/AppError";

export const SCHOOL_PLAN_CATALOG = {
  ESSENTIAL: {
    tier: "ESSENTIAL",
    label: "Plano Essencial",
    maxStudents: 200,
    maxTeachers: 25,
    monthlyEssayPregradeLimit: 300,
    monthlyTutorCallsLimit: 1500,
    monthlyAnalystCallsLimit: 100,
    monthlyTokenBudget: 2_000_000,
    defaultFeatures: {
      aiTutor: true,
      aiEssayPregrade: true,
      institutionalExams: true,
      guardianPortal: false,
    },
  },
  PRO: {
    tier: "PRO",
    label: "Plano Pro / Rede",
    maxStudents: 2000,
    maxTeachers: 150,
    monthlyEssayPregradeLimit: 3000,
    monthlyTutorCallsLimit: 15000,
    monthlyAnalystCallsLimit: 1000,
    monthlyTokenBudget: 20_000_000,
    defaultFeatures: {
      aiTutor: true,
      aiEssayPregrade: true,
      institutionalExams: true,
      guardianPortal: true,
    },
  },
} as const;

const UpdatePlanSchema = z.object({
  aiPlanTier: z.enum(["ESSENTIAL", "PRO"]),
  maxStudents: z.number().int().min(1).max(50000).optional(),
  maxTeachers: z.number().int().min(1).max(5000).optional(),
  monthlyTokenBudget: z.number().int().min(10000).max(500_000_000).optional(),
  featureFlags: z.record(z.string(), z.boolean()).optional(),
});

const GrantSupportAccessSchema = z.object({
  supportUserId: z.string().min(1),
  reason: z.string().trim().min(5).max(500),
  durationMinutes: z.number().int().min(5).max(24 * 60).default(60),
  scope: z.enum(["READ_ONLY_DIAGNOSTIC"]).default("READ_ONLY_DIAGNOSTIC"),
});

export class CommercialService {
  /**
   * Verifica no servidor se a escola ainda possui capacidade contratada para adicionar aluno ou professor.
   */
  async enforceSchoolCapacityLimit(schoolId: string, role: "STUDENT" | "TEACHER") {
    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true, name: true, maxStudents: true, maxTeachers: true, isActive: true },
    });
    if (!school || !school.isActive) {
      throw new AppError("Instituição escolar inativa ou não encontrada.", 404);
    }

    const currentCount = await prisma.user.count({
      where: { schoolId, role: role === "STUDENT" ? Role.STUDENT : Role.TEACHER, isActive: true },
    });

    const limit = role === "STUDENT" ? school.maxStudents : school.maxTeachers;
    if (currentCount >= limit) {
      throw new AppError(
        `Limite contratual do plano atingido (${currentCount}/${limit} ${role === "STUDENT" ? "alunos" : "professores"}).`,
        402
      );
    }

    return { currentCount, limit, usageRatio: currentCount / Math.max(1, limit) };
  }

  async updateSchoolPlanAndFeatures(actorId: string, schoolId: string, rawInput: unknown) {
    const parsed = UpdatePlanSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || "Configuração de plano inválida.", 400);
    }
    const d = parsed.data;
    const preset = SCHOOL_PLAN_CATALOG[d.aiPlanTier];

    const updated = await prisma.school.update({
      where: { id: schoolId },
      data: {
        aiPlanTier: d.aiPlanTier as AiPlanTier,
        maxStudents: d.maxStudents ?? preset.maxStudents,
        maxTeachers: d.maxTeachers ?? preset.maxTeachers,
        monthlyEssayPregradeLimit: preset.monthlyEssayPregradeLimit,
        monthlyTutorCallsLimit: preset.monthlyTutorCallsLimit,
        monthlyAnalystCallsLimit: preset.monthlyAnalystCallsLimit,
        monthlyTokenBudget: d.monthlyTokenBudget ?? preset.monthlyTokenBudget,
        featureFlags: d.featureFlags ?? preset.defaultFeatures,
      },
      select: {
        id: true,
        name: true,
        aiPlanTier: true,
        maxStudents: true,
        maxTeachers: true,
        monthlyTokenBudget: true,
        featureFlags: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        schoolId,
        actorId,
        actorName: "ADMIN",
        action: "SCHOOL_PLAN_UPDATED",
        targetType: "School",
        targetId: schoolId,
        details: {
          aiPlanTier: updated.aiPlanTier,
          maxStudents: updated.maxStudents,
          maxTeachers: updated.maxTeachers,
          monthlyTokenBudget: updated.monthlyTokenBudget,
          featureFlags: updated.featureFlags,
          result: "SUCCESS",
        },
      },
    });

    return updated;
  }

  async getSchoolCommercialOverview(schoolId: string) {
    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: {
        id: true,
        name: true,
        aiPlanTier: true,
        maxStudents: true,
        maxTeachers: true,
        monthlyTokenBudget: true,
        featureFlags: true,
      },
    });
    if (!school) {
      throw new AppError("Escola não encontrada.", 404);
    }

    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);

    const [activeStudents, activeTeachers, aiAgg] = await Promise.all([
      prisma.user.count({ where: { schoolId, role: Role.STUDENT, isActive: true } }),
      prisma.user.count({ where: { schoolId, role: Role.TEACHER, isActive: true } }),
      prisma.aiExecutionLog.aggregate({
        where: { schoolId, createdAt: { gte: monthStart } },
        _sum: { promptTokens: true, completionTokens: true },
        _count: true,
      }),
    ]);

    const tokensUsed =
      (aiAgg._sum?.promptTokens || 0) + (aiAgg._sum?.completionTokens || 0);
    const studentRatio = activeStudents / Math.max(1, school.maxStudents);
    const teacherRatio = activeTeachers / Math.max(1, school.maxTeachers);
    const tokenRatio = tokensUsed / Math.max(1, school.monthlyTokenBudget);

    const alerts: string[] = [];
    if (studentRatio >= 0.8) alerts.push("Uso de vagas de alunos acima de 80% do plano.");
    if (teacherRatio >= 0.8) alerts.push("Uso de vagas de professores acima de 80% do plano.");
    if (tokenRatio >= 0.8) alerts.push("Consumo mensal de IA acima de 80% da cota.");

    return {
      school,
      usage: {
        activeStudents,
        maxStudents: school.maxStudents,
        activeTeachers,
        maxTeachers: school.maxTeachers,
        aiCallsMonth: aiAgg._count || 0,
        aiTokensMonth: tokensUsed,
        monthlyTokenBudget: school.monthlyTokenBudget,
      },
      alerts,
    };
  }

  async grantSupportAccess(
    actor: { id: string; role: Role; schoolId?: string | null },
    schoolId: string,
    rawInput: unknown
  ) {
    if (actor.role !== Role.ADMIN && actor.schoolId !== schoolId) {
      throw new AppError("Sem permissão para conceder acesso de suporte para outra escola.", 403);
    }

    const parsed = GrantSupportAccessSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || "Dados de acesso de suporte inválidos.", 400);
    }
    const d = parsed.data;

    const supportUser = await prisma.user.findUnique({
      where: { id: d.supportUserId },
      select: { id: true, role: true, isActive: true },
    });
    if (!supportUser || supportUser.role !== Role.ADMIN || !supportUser.isActive) {
      throw new AppError("Usuário de suporte deve ser um administrador ativo da plataforma.", 400);
    }

    const expiresAt = new Date(Date.now() + d.durationMinutes * 60_000);
    const grant = await prisma.supportAccessGrant.create({
      data: {
        schoolId,
        supportUserId: d.supportUserId,
        grantedById: actor.id,
        reason: d.reason,
        scope: d.scope,
        expiresAt,
      },
    });

    await prisma.auditLog.create({
      data: {
        schoolId,
        actorId: actor.id,
        actorName: actor.role,
        action: "SUPPORT_ACCESS_GRANTED",
        targetType: "SupportAccessGrant",
        targetId: grant.id,
        details: {
          supportUserId: d.supportUserId,
          scope: d.scope,
          expiresAt: expiresAt.toISOString(),
          reason: d.reason,
          result: "SUCCESS",
        },
      },
    });

    return grant;
  }

  async revokeSupportAccess(
    actor: { id: string; role: Role; schoolId?: string | null },
    grantId: string
  ) {
    const grant = await prisma.supportAccessGrant.findUnique({ where: { id: grantId } });
    if (!grant) {
      throw new AppError("Concessão de acesso de suporte não encontrada.", 404);
    }
    if (actor.role !== Role.ADMIN && actor.schoolId !== grant.schoolId) {
      throw new AppError("Sem permissão para revogar este acesso de suporte.", 403);
    }

    const revoked = await prisma.supportAccessGrant.update({
      where: { id: grantId },
      data: { revokedAt: new Date() },
    });

    await prisma.auditLog.create({
      data: {
        schoolId: grant.schoolId,
        actorId: actor.id,
        actorName: actor.role,
        action: "SUPPORT_ACCESS_REVOKED",
        targetType: "SupportAccessGrant",
        targetId: grantId,
        details: { supportUserId: grant.supportUserId, result: "SUCCESS" },
      },
    });

    return revoked;
  }

  async assertActiveSupportAccess(supportUserId: string, schoolId: string) {
    const activeGrant = await prisma.supportAccessGrant.findFirst({
      where: {
        supportUserId,
        schoolId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { expiresAt: "desc" },
    });

    if (!activeGrant) {
      throw new AppError(
        "Acesso de suporte não autorizado, expirado ou revogado para esta instituição.",
        403
      );
    }

    return activeGrant;
  }
}

export const commercialService = new CommercialService();
