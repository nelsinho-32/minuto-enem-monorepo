import { prisma } from "../lib/prisma";
import { AppError } from "../errors/AppError";
import { Sentry } from "../sentry";
import { getDefaultModelName } from "./provider";
import { aiQuotaService } from "./quota.service";

export interface AgentUsageMetrics {
  promptTokens?: number;
  completionTokens?: number;
  inputTokens?: number;
  outputTokens?: number;
}

export interface TrackAgentExecutionContext {
  userId: string;
  schoolId?: string | null;
  role: string;
  agentName: string;
  model?: string;
  toolsUsed?: string[];
}

export interface TrackedAgentOutcome<T> {
  result: T;
  usage?: AgentUsageMetrics | null;
  toolsUsed?: string[];
  model?: string;
}

function normalizeTokenCount(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? Math.round(num) : 0;
}

function extractPromptTokens(usage?: AgentUsageMetrics | null): number {
  if (!usage) return 0;
  return normalizeTokenCount(usage.promptTokens ?? usage.inputTokens ?? 0);
}

function extractCompletionTokens(usage?: AgentUsageMetrics | null): number {
  if (!usage) return 0;
  return normalizeTokenCount(usage.completionTokens ?? usage.outputTokens ?? 0);
}

/**
 * Grava o registro de execução de IA no banco de forma resiliente (fail-safe).
 * Caso a gravação no banco falhe, captura o erro silenciosamente para nunca derrubar a requisição.
 */
async function safePersistAiExecutionLog(payload: {
  userId: string;
  schoolId?: string | null;
  role: string;
  agentName: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
  toolsUsed: string[];
  status: "SUCCESS" | "ERROR";
  errorMessage?: string | null;
}): Promise<void> {
  try {
    await prisma.aiExecutionLog.create({
      data: {
        userId: payload.userId,
        schoolId: payload.schoolId ?? null,
        role: payload.role || "STUDENT",
        agentName: payload.agentName,
        model: payload.model,
        promptTokens: payload.promptTokens,
        completionTokens: payload.completionTokens,
        latencyMs: payload.latencyMs,
        toolsUsed: payload.toolsUsed,
        status: payload.status,
        errorMessage: payload.errorMessage ?? null,
      },
    });
  } catch (logError) {
    Sentry.addBreadcrumb({
      category: "ai.observability",
      message: "Falha ao persistir AiExecutionLog no banco de dados",
      level: "warning",
      data: {
        agentName: payload.agentName,
        userId: payload.userId,
        schoolId: payload.schoolId,
        status: payload.status,
      },
    });
    console.warn(
      `⚠️ [AI Observability] Não foi possível salvar AiExecutionLog para ${payload.agentName}:`,
      logError instanceof Error ? logError.message : logError
    );
  }
}

/**
 * Wrapper de observabilidade e controle de custo por escola para execuções de agentes de IA.
 * - Valida a cota mensal da escola (B2B) ou do aluno individual (B2C) antes da chamada.
 * - Mede a latência de ponta a ponta (`latencyMs`).
 * - Captura consumo de tokens (`promptTokens` e `completionTokens`) e ferramentas invocadas (`toolsUsed`).
 * - Persiste em `AiExecutionLog` via Prisma sem derrubar a requisição se o log falhar.
 */
export async function trackAgentExecution<T>(
  context: TrackAgentExecutionContext,
  executor: () => Promise<TrackedAgentOutcome<T>>
): Promise<T> {
  // 1. Verifica e aplica o guardrail de cota antes de gastar chamadas/tokens na API de IA
  const quotaStatus = await aiQuotaService.assertQuotaBeforeExecution({
    userId: context.userId,
    schoolId: context.schoolId ?? null,
    role: context.role,
    agentName: context.agentName,
  });

  const resolvedSchoolId = quotaStatus.effectiveSchoolId ?? context.schoolId ?? null;
  const startTime = Date.now();
  const fallbackModel = context.model || getDefaultModelName();

  try {
    const outcome = await executor();
    const latencyMs = Math.max(0, Date.now() - startTime);
    const promptTokens = extractPromptTokens(outcome.usage);
    const completionTokens = extractCompletionTokens(outcome.usage);
    const toolsUsed = Array.from(
      new Set([...(context.toolsUsed || []), ...(outcome.toolsUsed || [])])
    );
    const resolvedModel = outcome.model || fallbackModel;

    await safePersistAiExecutionLog({
      userId: context.userId,
      schoolId: resolvedSchoolId,
      role: context.role,
      agentName: context.agentName,
      model: resolvedModel,
      promptTokens,
      completionTokens,
      latencyMs,
      toolsUsed,
      status: "SUCCESS",
    });

    // Anexa flag de alerta >= 80% de cota se o retorno for um objeto e o chamador for gestão escolar
    if (
      quotaStatus.warning80Percent &&
      outcome.result &&
      typeof outcome.result === "object" &&
      !Array.isArray(outcome.result)
    ) {
      (outcome.result as Record<string, unknown>).quotaWarning80Percent = true;
      if (quotaStatus.warningMessage) {
        (outcome.result as Record<string, unknown>).quotaWarningMessage =
          quotaStatus.warningMessage;
      }
    }

    return outcome.result;
  } catch (executionError) {
    if (executionError instanceof AppError) {
      throw executionError;
    }

    const latencyMs = Math.max(0, Date.now() - startTime);
    const errorMessage =
      executionError instanceof Error
        ? executionError.message
        : String(executionError || "Erro desconhecido na execução do agente de IA");

    await safePersistAiExecutionLog({
      userId: context.userId,
      schoolId: resolvedSchoolId,
      role: context.role,
      agentName: context.agentName,
      model: fallbackModel,
      promptTokens: 0,
      completionTokens: 0,
      latencyMs,
      toolsUsed: context.toolsUsed || [],
      status: "ERROR",
      errorMessage,
    });

    throw executionError;
  }
}
