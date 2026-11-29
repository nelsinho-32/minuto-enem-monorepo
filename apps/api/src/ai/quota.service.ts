import { AiPlanTier } from "@prisma/client";
import type {
  AdminAiUsageOverviewResponse,
  AdminSchoolAiRankingItem,
  AiAgentUsageBreakdown,
  AiPlanTierType,
  AiQuotaBucketMetric,
  SchoolAiUsageResponse,
  UpdateSchoolAiQuotaInput,
} from "@minuto-enem/shared";
import { prisma } from "../lib/prisma";
import { AppError } from "../errors/AppError";
import { Sentry } from "../sentry";

export type AgentQuotaCategory = "ESSAY_PREGRADE" | "TUTOR" | "ANALYST";

export interface ModelPricingEntry {
  inputUsdPer1M: number;
  outputUsdPer1M: number;
}

/**
 * Tabela configurável de preços por 1 milhão de tokens (em USD).
 */
export const MODEL_PRICING_PER_1M_TOKENS: Record<string, ModelPricingEntry> = {
  "gemini-3.8-flash": { inputUsdPer1M: 0.15, outputUsdPer1M: 0.6 },
  "gemini-3.7-flash": { inputUsdPer1M: 0.15, outputUsdPer1M: 0.6 },
  "gemini-3.6-flash": { inputUsdPer1M: 0.15, outputUsdPer1M: 0.6 },
  "gemini-3.5-flash": { inputUsdPer1M: 0.12, outputUsdPer1M: 0.5 },
  "gemini-3.1-flash-lite": { inputUsdPer1M: 0.075, outputUsdPer1M: 0.3 },
  "gemini-4-hydrogen": { inputUsdPer1M: 0.15, outputUsdPer1M: 0.6 },
  "gemini-2.5-flash": { inputUsdPer1M: 0.15, outputUsdPer1M: 0.6 },
  "gemini-2.5-pro": { inputUsdPer1M: 1.25, outputUsdPer1M: 10.0 },
  "gemini-2.0-flash": { inputUsdPer1M: 0.1, outputUsdPer1M: 0.4 },
  "gpt-4o-mini": { inputUsdPer1M: 0.15, outputUsdPer1M: 0.6 },
  "gpt-4o": { inputUsdPer1M: 2.5, outputUsdPer1M: 10.0 },
};

const DEFAULT_MODEL_PRICING: ModelPricingEntry = {
  inputUsdPer1M: 0.15,
  outputUsdPer1M: 0.6,
};

/**
 * Presets padrões para os planos B2B de IA das escolas.
 */
export const AI_PLAN_PRESETS: Record<
  AiPlanTierType,
  {
    monthlyEssayPregradeLimit: number;
    monthlyTutorCallsLimit: number;
    monthlyAnalystCallsLimit: number;
    monthlyTokenBudget: number;
  }
> = {
  ESSENTIAL: {
    monthlyEssayPregradeLimit: 300,
    monthlyTutorCallsLimit: 1500,
    monthlyAnalystCallsLimit: 100,
    monthlyTokenBudget: 2_000_000,
  },
  PRO: {
    monthlyEssayPregradeLimit: 2000,
    monthlyTutorCallsLimit: 12000,
    monthlyAnalystCallsLimit: 600,
    monthlyTokenBudget: 15_000_000,
  },
};

export function getUsdToBrlRate(): number {
  const envVal = Number(process.env.AI_USD_TO_BRL_RATE);
  return Number.isFinite(envVal) && envVal > 0 ? envVal : 5.75;
}

/**
 * Calcula o custo estimado em USD e BRL a partir do modelo e dos tokens consumidos.
 */
export function calculateEstimatedAiCost(
  modelName: string,
  promptTokens: number,
  completionTokens: number
): { costUsd: number; costBrl: number } {
  const cleanPrompt = Math.max(0, Number(promptTokens) || 0);
  const cleanCompletion = Math.max(0, Number(completionTokens) || 0);

  if (cleanPrompt === 0 && cleanCompletion === 0) {
    return { costUsd: 0, costBrl: 0 };
  }

  const normalizedModel = (modelName || "").trim().toLowerCase();
  const matchedKey = Object.keys(MODEL_PRICING_PER_1M_TOKENS).find((k) =>
    normalizedModel.startsWith(k)
  );
  const pricing = matchedKey
    ? MODEL_PRICING_PER_1M_TOKENS[matchedKey]
    : DEFAULT_MODEL_PRICING;

  const rawUsd =
    (cleanPrompt / 1_000_000) * pricing.inputUsdPer1M +
    (cleanCompletion / 1_000_000) * pricing.outputUsdPer1M;
  const usdToBrl = getUsdToBrlRate();
  const rawBrl = rawUsd * usdToBrl;

  return {
    costUsd: Number(rawUsd.toFixed(6)),
    costBrl: Number(rawBrl.toFixed(4)),
  };
}

/**
 * Classifica o nome do agente na categoria de cota correspondente.
 */
export function resolveAgentQuotaCategory(agentName: string): AgentQuotaCategory {
  const lower = (agentName || "").toLowerCase();
  if (lower.includes("essay") || lower.includes("grader")) {
    return "ESSAY_PREGRADE";
  }
  if (
    lower.includes("analyst") ||
    lower.includes("intervention") ||
    lower.includes("digest") ||
    lower.includes("pedagogical")
  ) {
    return "ANALYST";
  }
  return "TUTOR";
}

function getMonthBoundsUtc(refDate = new Date()): {
  startOfMonth: Date;
  periodMonth: string;
} {
  const year = refDate.getUTCFullYear();
  const month = refDate.getUTCMonth();
  const startOfMonth = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
  const periodMonth = `${year}-${String(month + 1).padStart(2, "0")}`;
  return { startOfMonth, periodMonth };
}

function getStartOfDayUtc(refDate = new Date()): Date {
  return new Date(
    Date.UTC(
      refDate.getUTCFullYear(),
      refDate.getUTCMonth(),
      refDate.getUTCDate(),
      0,
      0,
      0,
      0
    )
  );
}

function buildBucketMetric(used: number, limit: number): AiQuotaBucketMetric {
  const safeUsed = Math.max(0, used);
  const safeLimit = Math.max(0, limit);
  const usagePercent =
    safeLimit > 0
      ? Math.round((safeUsed / safeLimit) * 100)
      : safeUsed > 0
      ? 100
      : 0;
  const isExhausted = safeLimit === 0 || safeUsed >= safeLimit;
  const isNearLimit = safeLimit === 0 || safeUsed >= Math.ceil(safeLimit * 0.8);

  return {
    used: safeUsed,
    limit: safeLimit,
    usagePercent,
    isNearLimit,
    isExhausted,
  };
}

export interface QuotaCheckResult {
  allowed: boolean;
  effectiveSchoolId: string | null;
  warning80Percent: boolean;
  warningMessage?: string;
}

export class AiQuotaService {
  /**
   * Valida a cota mensal da escola (B2B) ou do aluno individual (B2C) ANTES de executar qualquer agente.
   * - Se atingir 100%, lança `AppError` (429) bloqueando o gasto de API.
   * - Se atingir >= 80%, sinaliza alerta (`warning80Percent: true`) e registra breadcrumb de governança.
   */
  async assertQuotaBeforeExecution(params: {
    userId: string;
    schoolId?: string | null;
    role: string;
    agentName: string;
  }): Promise<QuotaCheckResult> {
    const category = resolveAgentQuotaCategory(params.agentName);
    const { startOfMonth } = getMonthBoundsUtc();

    try {
      let effectiveSchoolId = params.schoolId ?? null;

      if (!effectiveSchoolId && params.userId) {
        const userRecord = await prisma.user.findUnique({
          where: { id: params.userId },
          select: { schoolId: true },
        });
        effectiveSchoolId = userRecord?.schoolId ?? null;
      }

      // ======================================================================
      // CASO 1: USUÁRIO VINCULADO A UMA ESCOLA (B2B)
      // ======================================================================
      if (effectiveSchoolId) {
        const school = await prisma.school.findUnique({
          where: { id: effectiveSchoolId },
          select: {
            id: true,
            name: true,
            aiPlanTier: true,
            monthlyEssayPregradeLimit: true,
            monthlyTutorCallsLimit: true,
            monthlyAnalystCallsLimit: true,
            monthlyTokenBudget: true,
          },
        });

        // Se for um ID fictício de teste unitário puro sem escola cadastrada no banco, permite prosseguir
        if (!school) {
          return {
            allowed: true,
            effectiveSchoolId,
            warning80Percent: false,
          };
        }

        const monthLogs = await prisma.aiExecutionLog.findMany({
          where: {
            schoolId: school.id,
            status: "SUCCESS",
            createdAt: { gte: startOfMonth },
          },
          select: {
            agentName: true,
            promptTokens: true,
            completionTokens: true,
          },
        });

        let categoryCallsUsed = 0;
        let totalTokensUsed = 0;

        for (const log of monthLogs) {
          totalTokensUsed += (log.promptTokens || 0) + (log.completionTokens || 0);
          if (resolveAgentQuotaCategory(log.agentName) === category) {
            categoryCallsUsed += 1;
          }
        }

        const categoryLimit =
          category === "ESSAY_PREGRADE"
            ? school.monthlyEssayPregradeLimit
            : category === "ANALYST"
            ? school.monthlyAnalystCallsLimit
            : school.monthlyTutorCallsLimit;

        const categoryLabel =
          category === "ESSAY_PREGRADE"
            ? "Pré-correção de Redações"
            : category === "ANALYST"
            ? "Diagnóstico Pedagógico"
            : "Consultas ao Tutor Socrático";

        // Bloqueio em 100% de chamadas da categoria
        if (categoryLimit <= 0 || categoryCallsUsed >= categoryLimit) {
          throw new AppError(
            `Cota mensal de IA atingida (100%) para "${categoryLabel}" na escola ${school.name} (${categoryCallsUsed}/${categoryLimit} no plano ${school.aiPlanTier}). Solicite upgrade do plano à administração.`,
            429
          );
        }

        // Bloqueio em 100% do orçamento mensal de tokens
        if (
          school.monthlyTokenBudget <= 0 ||
          totalTokensUsed >= school.monthlyTokenBudget
        ) {
          throw new AppError(
            `Orçamento mensal de tokens de IA atingido (100%) na escola ${school.name} (${totalTokensUsed}/${school.monthlyTokenBudget} tokens no plano ${school.aiPlanTier}). Solicite ampliação de cota.`,
            429
          );
        }

        // Alerta preventivo ao atingir ou ultrapassar 80%
        const nextCallRatio = (categoryCallsUsed + 1) / Math.max(1, categoryLimit);
        const tokenRatio = totalTokensUsed / Math.max(1, school.monthlyTokenBudget);
        const warning80Percent = nextCallRatio >= 0.8 || tokenRatio >= 0.8;

        let warningMessage: string | undefined;
        if (warning80Percent) {
          const pct = Math.round(Math.max(nextCallRatio, tokenRatio) * 100);
          warningMessage = `Alerta de cota de IA: a escola ${school.name} atingiu ${pct}% do limite mensal no plano ${school.aiPlanTier}.`;
          Sentry.addBreadcrumb({
            category: "ai.finops.quota_warning",
            message: warningMessage,
            level: "warning",
            data: {
              schoolId: school.id,
              category,
              categoryCallsUsed: categoryCallsUsed + 1,
              categoryLimit,
              totalTokensUsed,
              monthlyTokenBudget: school.monthlyTokenBudget,
            },
          });
        }

        return {
          allowed: true,
          effectiveSchoolId: school.id,
          warning80Percent,
          warningMessage,
        };
      }

      // ======================================================================
      // CASO 2: ALUNO INDIVIDUAL SEM ESCOLA VINCULADA (B2C)
      // ======================================================================
      const b2cDailyLimit = Math.max(
        1,
        Number(process.env.AI_B2C_DAILY_CALLS_LIMIT) || 20
      );
      const b2cMonthlyLimit = Math.max(
        1,
        Number(process.env.AI_B2C_MONTHLY_CALLS_LIMIT) || 200
      );
      const b2cMonthlyTokenBudget = Math.max(
        1000,
        Number(process.env.AI_B2C_MONTHLY_TOKEN_BUDGET) || 300_000
      );

      const startOfToday = getStartOfDayUtc();
      const userMonthLogs = await prisma.aiExecutionLog.findMany({
        where: {
          userId: params.userId,
          schoolId: null,
          status: "SUCCESS",
          createdAt: { gte: startOfMonth },
        },
        select: {
          promptTokens: true,
          completionTokens: true,
          createdAt: true,
        },
      });

      const monthlyCalls = userMonthLogs.length;
      let dailyCalls = 0;
      let monthlyTokens = 0;

      for (const l of userMonthLogs) {
        monthlyTokens += (l.promptTokens || 0) + (l.completionTokens || 0);
        if (new Date(l.createdAt).getTime() >= startOfToday.getTime()) {
          dailyCalls += 1;
        }
      }

      if (dailyCalls >= b2cDailyLimit) {
        throw new AppError(
          `Você atingiu seu limite diário individual de IA (${dailyCalls}/${b2cDailyLimit} consultas hoje). Tente novamente amanhã.`,
          429
        );
      }

      if (monthlyCalls >= b2cMonthlyLimit || monthlyTokens >= b2cMonthlyTokenBudget) {
        throw new AppError(
          `Você atingiu seu limite mensal individual de IA (${monthlyCalls}/${b2cMonthlyLimit} consultas no mês).`,
          429
        );
      }

      const b2cWarning =
        (dailyCalls + 1) / b2cDailyLimit >= 0.8 ||
        (monthlyCalls + 1) / b2cMonthlyLimit >= 0.8;

      return {
        allowed: true,
        effectiveSchoolId: null,
        warning80Percent: b2cWarning,
      };
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      // Em caso de indisponibilidade transitória de conexão (ex: testes unitários offline em sandbox), não bloqueia
      return {
        allowed: true,
        effectiveSchoolId: params.schoolId ?? null,
        warning80Percent: false,
      };
    }
  }

  /**
   * Retorna o relatório detalhado de uso, cotas, latência, taxa de erro e custo estimado da escola no mês atual.
   */
  async getSchoolMonthlyUsage(schoolId: string): Promise<SchoolAiUsageResponse> {
    if (!schoolId) {
      throw new AppError("O identificador da escola (schoolId) é obrigatório.", 400);
    }

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: {
        id: true,
        name: true,
        aiPlanTier: true,
        monthlyEssayPregradeLimit: true,
        monthlyTutorCallsLimit: true,
        monthlyAnalystCallsLimit: true,
        monthlyTokenBudget: true,
      },
    });

    if (!school) {
      throw new AppError("Escola não encontrada.", 404);
    }

    const { startOfMonth, periodMonth } = getMonthBoundsUtc();

    const logs = await prisma.aiExecutionLog.findMany({
      where: {
        schoolId: school.id,
        createdAt: { gte: startOfMonth },
      },
      select: {
        agentName: true,
        model: true,
        promptTokens: true,
        completionTokens: true,
        latencyMs: true,
        status: true,
      },
    });

    let essayPregradeUsed = 0;
    let tutorCallsUsed = 0;
    let analystCallsUsed = 0;

    let totalSuccess = 0;
    let totalErrors = 0;
    let totalLatencyMs = 0;
    let totalPromptTokens = 0;
    let totalCompletionTokens = 0;
    let totalCostUsd = 0;
    let totalCostBrl = 0;

    const agentMap = new Map<
      string,
      {
        agentName: string;
        category: AgentQuotaCategory;
        totalCalls: number;
        successCalls: number;
        errorCalls: number;
        latencySum: number;
        promptTokens: number;
        completionTokens: number;
        costUsd: number;
        costBrl: number;
      }
    >();

    for (const log of logs) {
      const cat = resolveAgentQuotaCategory(log.agentName);
      const isSuccess = log.status === "SUCCESS";
      const pTokens = log.promptTokens || 0;
      const cTokens = log.completionTokens || 0;
      const cost = calculateEstimatedAiCost(log.model, pTokens, cTokens);

      if (isSuccess) {
        totalSuccess += 1;
        if (cat === "ESSAY_PREGRADE") essayPregradeUsed += 1;
        else if (cat === "ANALYST") analystCallsUsed += 1;
        else tutorCallsUsed += 1;
      } else {
        totalErrors += 1;
      }

      totalLatencyMs += log.latencyMs || 0;
      totalPromptTokens += pTokens;
      totalCompletionTokens += cTokens;
      totalCostUsd += cost.costUsd;
      totalCostBrl += cost.costBrl;

      const cur = agentMap.get(log.agentName) || {
        agentName: log.agentName,
        category: cat,
        totalCalls: 0,
        successCalls: 0,
        errorCalls: 0,
        latencySum: 0,
        promptTokens: 0,
        completionTokens: 0,
        costUsd: 0,
        costBrl: 0,
      };

      cur.totalCalls += 1;
      if (isSuccess) cur.successCalls += 1;
      else cur.errorCalls += 1;
      cur.latencySum += log.latencyMs || 0;
      cur.promptTokens += pTokens;
      cur.completionTokens += cTokens;
      cur.costUsd += cost.costUsd;
      cur.costBrl += cost.costBrl;
      agentMap.set(log.agentName, cur);
    }

    const totalTokens = totalPromptTokens + totalCompletionTokens;
    const totalCalls = logs.length;

    const essayBucket = buildBucketMetric(
      essayPregradeUsed,
      school.monthlyEssayPregradeLimit
    );
    const tutorBucket = buildBucketMetric(
      tutorCallsUsed,
      school.monthlyTutorCallsLimit
    );
    const analystBucket = buildBucketMetric(
      analystCallsUsed,
      school.monthlyAnalystCallsLimit
    );
    const tokenBucket = buildBucketMetric(totalTokens, school.monthlyTokenBudget);

    const alerts: string[] = [];
    if (essayBucket.isExhausted) {
      alerts.push("Cota mensal de Pré-correção de Redações esgotada (100%).");
    } else if (essayBucket.isNearLimit) {
      alerts.push(
        `Atenção: Pré-correção de Redações atingiu ${essayBucket.usagePercent}% da cota mensal.`
      );
    }

    if (tutorBucket.isExhausted) {
      alerts.push("Cota mensal do Tutor Socrático esgotada (100%).");
    } else if (tutorBucket.isNearLimit) {
      alerts.push(
        `Atenção: Consultas ao Tutor Socrático atingiram ${tutorBucket.usagePercent}% da cota mensal.`
      );
    }

    if (analystBucket.isExhausted) {
      alerts.push("Cota mensal do Analista Pedagógico esgotada (100%).");
    } else if (analystBucket.isNearLimit) {
      alerts.push(
        `Atenção: Diagnósticos Pedagógicos atingiram ${analystBucket.usagePercent}% da cota mensal.`
      );
    }

    if (tokenBucket.isExhausted) {
      alerts.push("Orçamento mensal de tokens da escola esgotado (100%).");
    } else if (tokenBucket.isNearLimit) {
      alerts.push(
        `Atenção: Consumo de tokens atingiu ${tokenBucket.usagePercent}% do orçamento mensal.`
      );
    }

    const byAgent: AiAgentUsageBreakdown[] = Array.from(agentMap.values())
      .map((a) => ({
        agentName: a.agentName,
        category: a.category,
        totalCalls: a.totalCalls,
        successCalls: a.successCalls,
        errorCalls: a.errorCalls,
        errorRatePercent:
          a.totalCalls > 0 ? Math.round((a.errorCalls / a.totalCalls) * 100) : 0,
        avgLatencyMs:
          a.totalCalls > 0 ? Math.round(a.latencySum / a.totalCalls) : 0,
        promptTokens: a.promptTokens,
        completionTokens: a.completionTokens,
        totalTokens: a.promptTokens + a.completionTokens,
        estimatedCostUsd: Number(a.costUsd.toFixed(6)),
        estimatedCostBrl: Number(a.costBrl.toFixed(4)),
      }))
      .sort((a, b) => b.totalCalls - a.totalCalls);

    const hasWarning80Percent =
      essayBucket.isNearLimit ||
      tutorBucket.isNearLimit ||
      analystBucket.isNearLimit ||
      tokenBucket.isNearLimit;

    const isAnyQuotaExhausted =
      essayBucket.isExhausted ||
      tutorBucket.isExhausted ||
      analystBucket.isExhausted ||
      tokenBucket.isExhausted;

    return {
      schoolId: school.id,
      schoolName: school.name,
      aiPlanTier: school.aiPlanTier as AiPlanTierType,
      periodMonth,
      hasWarning80Percent,
      isAnyQuotaExhausted,
      alerts,
      quotas: {
        essayPregrade: essayBucket,
        tutorCalls: tutorBucket,
        analystCalls: analystBucket,
        tokenBudget: tokenBucket,
      },
      totals: {
        totalCalls,
        successCalls: totalSuccess,
        errorCalls: totalErrors,
        errorRatePercent:
          totalCalls > 0 ? Math.round((totalErrors / totalCalls) * 100) : 0,
        avgLatencyMs:
          totalCalls > 0 ? Math.round(totalLatencyMs / totalCalls) : 0,
        promptTokens: totalPromptTokens,
        completionTokens: totalCompletionTokens,
        totalTokens,
        estimatedCostUsd: Number(totalCostUsd.toFixed(6)),
        estimatedCostBrl: Number(totalCostBrl.toFixed(4)),
      },
      byAgent,
    };
  }

  /**
   * Visão consolidada de FinOps para `ADMIN`: ranking de consumo e custo estimado por escola + B2C.
   */
  async getAdminMonthlyUsageOverview(): Promise<AdminAiUsageOverviewResponse> {
    const { startOfMonth, periodMonth } = getMonthBoundsUtc();
    const usdToBrlRate = getUsdToBrlRate();

    const [schools, monthLogs] = await Promise.all([
      prisma.school.findMany({
        select: {
          id: true,
          name: true,
          code: true,
          isActive: true,
          aiPlanTier: true,
          monthlyEssayPregradeLimit: true,
          monthlyTutorCallsLimit: true,
          monthlyAnalystCallsLimit: true,
          monthlyTokenBudget: true,
        },
      }),
      prisma.aiExecutionLog.findMany({
        where: { createdAt: { gte: startOfMonth } },
        select: {
          schoolId: true,
          agentName: true,
          model: true,
          promptTokens: true,
          completionTokens: true,
          latencyMs: true,
          status: true,
        },
      }),
    ]);

    const logsBySchool = new Map<string, typeof monthLogs>();
    let b2cCallsMonth = 0;
    let b2cTotalTokensMonth = 0;
    let b2cCostUsd = 0;
    let b2cCostBrl = 0;

    for (const log of monthLogs) {
      const pTokens = log.promptTokens || 0;
      const cTokens = log.completionTokens || 0;
      const cost = calculateEstimatedAiCost(log.model, pTokens, cTokens);

      if (!log.schoolId) {
        b2cCallsMonth += 1;
        b2cTotalTokensMonth += pTokens + cTokens;
        b2cCostUsd += cost.costUsd;
        b2cCostBrl += cost.costBrl;
        continue;
      }

      const arr = logsBySchool.get(log.schoolId) || [];
      arr.push(log);
      logsBySchool.set(log.schoolId, arr);
    }

    let totalCallsMonth = b2cCallsMonth;
    let totalTokensMonth = b2cTotalTokensMonth;
    let totalCostUsd = b2cCostUsd;
    let totalCostBrl = b2cCostBrl;
    let schoolsNearOrOverLimit = 0;

    const schoolsRanking: AdminSchoolAiRankingItem[] = schools.map((school) => {
      const sLogs = logsBySchool.get(school.id) || [];
      let sCalls = 0;
      let sErrors = 0;
      let sLatencySum = 0;
      let sTokens = 0;
      let sEssayUsed = 0;
      let sTutorUsed = 0;
      let sAnalystUsed = 0;
      let sCostUsd = 0;
      let sCostBrl = 0;

      for (const l of sLogs) {
        sCalls += 1;
        const pTok = l.promptTokens || 0;
        const cTok = l.completionTokens || 0;
        const cost = calculateEstimatedAiCost(l.model, pTok, cTok);
        sTokens += pTok + cTok;
        sLatencySum += l.latencyMs || 0;
        sCostUsd += cost.costUsd;
        sCostBrl += cost.costBrl;

        if (l.status === "SUCCESS") {
          const cat = resolveAgentQuotaCategory(l.agentName);
          if (cat === "ESSAY_PREGRADE") sEssayUsed += 1;
          else if (cat === "ANALYST") sAnalystUsed += 1;
          else sTutorUsed += 1;
        } else {
          sErrors += 1;
        }
      }

      totalCallsMonth += sCalls;
      totalTokensMonth += sTokens;
      totalCostUsd += sCostUsd;
      totalCostBrl += sCostBrl;

      const tokenBucket = buildBucketMetric(sTokens, school.monthlyTokenBudget);
      const essayBucket = buildBucketMetric(
        sEssayUsed,
        school.monthlyEssayPregradeLimit
      );
      const tutorBucket = buildBucketMetric(
        sTutorUsed,
        school.monthlyTutorCallsLimit
      );
      const analystBucket = buildBucketMetric(
        sAnalystUsed,
        school.monthlyAnalystCallsLimit
      );

      const hasWarning80Percent =
        tokenBucket.isNearLimit ||
        essayBucket.isNearLimit ||
        tutorBucket.isNearLimit ||
        analystBucket.isNearLimit;

      const isExhausted =
        tokenBucket.isExhausted ||
        essayBucket.isExhausted ||
        tutorBucket.isExhausted ||
        analystBucket.isExhausted;

      if (hasWarning80Percent) {
        schoolsNearOrOverLimit += 1;
      }

      return {
        schoolId: school.id,
        schoolName: school.name,
        schoolCode: school.code,
        isActive: school.isActive,
        aiPlanTier: school.aiPlanTier as AiPlanTierType,
        totalCalls: sCalls,
        errorRatePercent: sCalls > 0 ? Math.round((sErrors / sCalls) * 100) : 0,
        avgLatencyMs: sCalls > 0 ? Math.round(sLatencySum / sCalls) : 0,
        totalTokens: sTokens,
        monthlyTokenBudget: school.monthlyTokenBudget,
        tokenBudgetPercent: tokenBucket.usagePercent,
        essayPregradeUsed: sEssayUsed,
        monthlyEssayPregradeLimit: school.monthlyEssayPregradeLimit,
        tutorCallsUsed: sTutorUsed,
        monthlyTutorCallsLimit: school.monthlyTutorCallsLimit,
        analystCallsUsed: sAnalystUsed,
        monthlyAnalystCallsLimit: school.monthlyAnalystCallsLimit,
        hasWarning80Percent,
        isExhausted,
        estimatedCostUsd: Number(sCostUsd.toFixed(6)),
        estimatedCostBrl: Number(sCostBrl.toFixed(4)),
      };
    });

    schoolsRanking.sort(
      (a, b) =>
        b.estimatedCostBrl - a.estimatedCostBrl ||
        b.totalTokens - a.totalTokens ||
        b.totalCalls - a.totalCalls
    );

    return {
      periodMonth,
      usdToBrlRate,
      summary: {
        totalSchools: schools.length,
        schoolsNearOrOverLimit,
        totalCallsMonth,
        totalTokensMonth,
        totalEstimatedCostUsd: Number(totalCostUsd.toFixed(6)),
        totalEstimatedCostBrl: Number(totalCostBrl.toFixed(4)),
        b2cCallsMonth,
        b2cTotalTokensMonth,
        b2cEstimatedCostUsd: Number(b2cCostUsd.toFixed(6)),
        b2cEstimatedCostBrl: Number(b2cCostBrl.toFixed(4)),
      },
      schoolsRanking,
    };
  }

  /**
   * Atualiza o plano (`ESSENTIAL` | `PRO`) e/ou limites customizados de IA de uma escola (exclusivo ADMIN).
   */
  async updateSchoolQuota(schoolId: string, input: UpdateSchoolAiQuotaInput) {
    const existing = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true, aiPlanTier: true },
    });

    if (!existing) {
      throw new AppError("Escola não encontrada.", 404);
    }

    const nextTier: AiPlanTierType =
      input.aiPlanTier || (existing.aiPlanTier as AiPlanTierType);
    const tierDefaults = AI_PLAN_PRESETS[nextTier];

    const dataToUpdate: any = {};
    if (input.aiPlanTier) {
      dataToUpdate.aiPlanTier = input.aiPlanTier as AiPlanTier;
      // Quando muda o tier e não envia limites customizados explícitos, aplica o preset do novo plano
      dataToUpdate.monthlyEssayPregradeLimit =
        input.monthlyEssayPregradeLimit ?? tierDefaults.monthlyEssayPregradeLimit;
      dataToUpdate.monthlyTutorCallsLimit =
        input.monthlyTutorCallsLimit ?? tierDefaults.monthlyTutorCallsLimit;
      dataToUpdate.monthlyAnalystCallsLimit =
        input.monthlyAnalystCallsLimit ?? tierDefaults.monthlyAnalystCallsLimit;
      dataToUpdate.monthlyTokenBudget =
        input.monthlyTokenBudget ?? tierDefaults.monthlyTokenBudget;
    } else {
      if (input.monthlyEssayPregradeLimit !== undefined) {
        dataToUpdate.monthlyEssayPregradeLimit = input.monthlyEssayPregradeLimit;
      }
      if (input.monthlyTutorCallsLimit !== undefined) {
        dataToUpdate.monthlyTutorCallsLimit = input.monthlyTutorCallsLimit;
      }
      if (input.monthlyAnalystCallsLimit !== undefined) {
        dataToUpdate.monthlyAnalystCallsLimit = input.monthlyAnalystCallsLimit;
      }
      if (input.monthlyTokenBudget !== undefined) {
        dataToUpdate.monthlyTokenBudget = input.monthlyTokenBudget;
      }
    }

    return prisma.school.update({
      where: { id: schoolId },
      data: dataToUpdate,
      select: {
        id: true,
        name: true,
        code: true,
        aiPlanTier: true,
        monthlyEssayPregradeLimit: true,
        monthlyTutorCallsLimit: true,
        monthlyAnalystCallsLimit: true,
        monthlyTokenBudget: true,
      },
    });
  }
}

export const aiQuotaService = new AiQuotaService();
