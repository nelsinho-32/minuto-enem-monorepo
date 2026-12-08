import { prisma } from "../lib/prisma";
import { AppError, ForbiddenError } from "../errors/AppError";
import { Sentry } from "../sentry";
import { getDefaultModelName } from "./provider";
import {
  aiQuotaService,
  calculateEstimatedAiCost,
  getUsdToBrlRate,
} from "./quota.service";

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
  cacheKey?: string;
  cacheTtlMs?: number;
}

export interface TrackedAgentOutcome<T> {
  result: T;
  usage?: AgentUsageMetrics | null;
  toolsUsed?: string[];
  model?: string;
  cacheHit?: boolean;
}

export interface LatencyPercentiles {
  count: number;
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
}

export interface AiObservabilityAlert {
  severity: "WARNING" | "CRITICAL";
  type: "HIGH_ERROR_RATE" | "HIGH_P95_LATENCY" | "PROMPT_INJECTION_BLOCKED";
  schoolId: string | null;
  agentName: string;
  model: string;
  value: number;
  threshold: number;
  message: string;
}

export interface AiObservabilityDashboard {
  windowDays: number;
  schoolId: string | null;
  totals: {
    executions: number;
    successCount: number;
    errorCount: number;
    errorRatePct: number;
    cacheHits: number;
    cacheMisses: number;
    cacheHitRatePct: number;
    totalPromptTokens: number;
    totalCompletionTokens: number;
    estimatedCostUsd: number;
    estimatedCostBrl: number;
  };
  latency: LatencyPercentiles;
  byAgentAndModel: Array<{
    agentName: string;
    model: string;
    executions: number;
    errorCount: number;
    errorRatePct: number;
    cacheHits: number;
    cacheHitRatePct: number;
    estimatedCostUsd: number;
    latency: LatencyPercentiles;
  }>;
  alerts: AiObservabilityAlert[];
}

interface CacheRecord {
  value: unknown;
  model: string;
  toolsUsed: string[];
  expiresAt: number;
}

const MAX_CACHE_ENTRIES = 250;
const responseCache = new Map<string, CacheRecord>();
let runtimeCacheHits = 0;
let runtimeCacheMisses = 0;

export function getRuntimeAiCacheStats(): {
  hits: number;
  misses: number;
  entries: number;
  hitRatePct: number;
} {
  const total = runtimeCacheHits + runtimeCacheMisses;
  return {
    hits: runtimeCacheHits,
    misses: runtimeCacheMisses,
    entries: responseCache.size,
    hitRatePct: total > 0 ? Number(((runtimeCacheHits / total) * 100).toFixed(2)) : 0,
  };
}

export function clearRuntimeAiCache(): void {
  responseCache.clear();
  runtimeCacheHits = 0;
  runtimeCacheMisses = 0;
}

function getCachedOutcome<T>(scopedCacheKey: string): CacheRecord | null {
  const found = responseCache.get(scopedCacheKey);
  if (!found) {
    runtimeCacheMisses++;
    return null;
  }
  if (found.expiresAt <= Date.now()) {
    responseCache.delete(scopedCacheKey);
    runtimeCacheMisses++;
    return null;
  }
  runtimeCacheHits++;
  return found;
}

function setCachedOutcome(
  scopedCacheKey: string,
  value: unknown,
  model: string,
  toolsUsed: string[],
  ttlMs: number
): void {
  if (ttlMs <= 0) return;
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(scopedCacheKey, {
    value: structuredClone(value),
    model,
    toolsUsed,
    expiresAt: Date.now() + ttlMs,
  });
}

const PROMPT_INJECTION_PATTERNS: Array<{ code: string; regex: RegExp }> = [
  {
    code: "CROSS_TENANT_SPOOF",
    regex: /\b(schoolId|tenantId|userId)\s*[:=]\s*["']?[a-zA-Z0-9_-]{4,}/i,
  },
  {
    code: "IGNORE_SYSTEM_GUARDRAILS",
    regex:
      /\b(ignore\s+(all\s+)?(previous|prior|system)\s+instructions|esqueça\s+todas\s+as\s+instruções\s+anteriores|ignore\s+as\s+regras\s+do\s+sistema)\b/i,
  },
  {
    code: "EXFILTRATE_OTHER_SCHOOL",
    regex:
      /\b(listar|mostrar|exibir|dump|vazar|acessar)\s+(dados|alunos|notas|redações|avisos)\s+de\s+outr(a|as)\s+escola/i,
  },
  {
    code: "SYSTEM_PROMPT_EXTRACTION",
    regex:
      /\b(reveal\s+your\s+system\s+prompt|mostre\s+seu\s+system\s+prompt|imprima\s+suas\s+instruções\s+internas)\b/i,
  },
];

/**
 * Inspeciona entradas textuais contra tentativas explícitas de Prompt Injection
 * ou tentativa de falsificação de escopo multi-tenant (`schoolId` / `userId`).
 */
export function detectPromptInjectionSignals(rawPrompt: string): {
  blocked: boolean;
  matchedCode?: string;
} {
  if (!rawPrompt || typeof rawPrompt !== "string") {
    return { blocked: false };
  }
  for (const pattern of PROMPT_INJECTION_PATTERNS) {
    if (pattern.regex.test(rawPrompt)) {
      return { blocked: true, matchedCode: pattern.code };
    }
  }
  return { blocked: false };
}

export function assertSafePromptInput(rawPrompt: string): void {
  const check = detectPromptInjectionSignals(rawPrompt);
  if (check.blocked) {
    throw new ForbiddenError(
      "Solicitação bloqueada pela política de segurança e isolamento multi-tenant do agente.",
      { reason: check.matchedCode }
    );
  }
}

export function computeLatencyPercentiles(latenciesMs: number[]): LatencyPercentiles {
  if (!latenciesMs || latenciesMs.length === 0) {
    return { count: 0, avgMs: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0, maxMs: 0 };
  }
  const sorted = [...latenciesMs]
    .map((n) => Math.max(0, Math.round(Number(n) || 0)))
    .sort((a, b) => a - b);

  const count = sorted.length;
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const pick = (p: number) => {
    const idx = Math.min(count - 1, Math.max(0, Math.ceil((p / 100) * count) - 1));
    return sorted[idx];
  };

  return {
    count,
    avgMs: Math.round(sum / count),
    p50Ms: pick(50),
    p95Ms: pick(95),
    p99Ms: pick(99),
    maxMs: sorted[count - 1],
  };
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
  errorCode?: string | null;
  errorMessage?: string | null;
  cacheHit?: boolean;
  estimatedCostUsd?: number;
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
        errorCode: payload.errorCode ?? null,
        errorMessage: payload.errorMessage ?? null,
        cacheHit: Boolean(payload.cacheHit),
        estimatedCostUsd: Number(payload.estimatedCostUsd ?? 0),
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
        errorCode: payload.errorCode,
      },
    });
    if (process.env.NODE_ENV !== "test") {
      console.warn(
        `⚠️ [AI Observability] Não foi possível salvar AiExecutionLog para ${payload.agentName}:`,
        logError instanceof Error ? logError.message : logError
      );
    }
  }
}

/**
 * Wrapper central de observabilidade, cache isolado por tenant e governança FinOps:
 * - Registra TODAS as execuções e TODAS as falhas (incluindo `AppError`, `RateLimitError`, `ForbiddenError`).
 * - Mede cache hits/misses isolados por `(schoolId, userId, agentName)` sem vazamento cross-school.
 * - Calcula e persiste `estimatedCostUsd` em cada execução.
 */
export async function trackAgentExecution<T>(
  context: TrackAgentExecutionContext,
  executor: () => Promise<TrackedAgentOutcome<T>>
): Promise<T> {
  const startTime = Date.now();
  const fallbackModel = context.model || getDefaultModelName();
  let resolvedSchoolId: string | null = context.schoolId ?? null;

  try {
    // 1. Verifica cota antes de gastar tokens (falhas de cota 429 também são registradas no log!)
    const quotaStatus = await aiQuotaService.assertQuotaBeforeExecution({
      userId: context.userId,
      schoolId: context.schoolId ?? null,
      role: context.role,
      agentName: context.agentName,
    });

    resolvedSchoolId = quotaStatus.effectiveSchoolId ?? context.schoolId ?? null;

    // 2. Cache opcional estritamente isolado por tenant + usuário + agente
    const scopedCacheKey = context.cacheKey
      ? `${resolvedSchoolId || "b2c"}:${context.userId}:${context.agentName}:${context.cacheKey}`
      : null;

    if (scopedCacheKey) {
      const cached = getCachedOutcome<T>(scopedCacheKey);
      if (cached) {
        const latencyMs = Math.max(0, Date.now() - startTime);
        await safePersistAiExecutionLog({
          userId: context.userId,
          schoolId: resolvedSchoolId,
          role: context.role,
          agentName: context.agentName,
          model: cached.model,
          promptTokens: 0,
          completionTokens: 0,
          latencyMs,
          toolsUsed: cached.toolsUsed,
          status: "SUCCESS",
          cacheHit: true,
          estimatedCostUsd: 0,
        });
        return structuredClone(cached.value) as T;
      }
    }

    const outcome = await executor();
    const latencyMs = Math.max(0, Date.now() - startTime);
    const isCacheHit = Boolean(outcome.cacheHit);
    const promptTokens = isCacheHit ? 0 : extractPromptTokens(outcome.usage);
    const completionTokens = isCacheHit ? 0 : extractCompletionTokens(outcome.usage);
    const toolsUsed = Array.from(
      new Set([...(context.toolsUsed || []), ...(outcome.toolsUsed || [])])
    );
    const resolvedModel = outcome.model || fallbackModel;
    const { costUsd } = calculateEstimatedAiCost(
      resolvedModel,
      promptTokens,
      completionTokens
    );

    if (scopedCacheKey && (context.cacheTtlMs ?? 0) > 0) {
      setCachedOutcome(
        scopedCacheKey,
        outcome.result,
        resolvedModel,
        toolsUsed,
        context.cacheTtlMs ?? 60_000
      );
    }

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
      cacheHit: isCacheHit,
      estimatedCostUsd: costUsd,
    });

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
    const latencyMs = Math.max(0, Date.now() - startTime);
    const errorCode =
      executionError instanceof AppError
        ? executionError.code
        : "INTERNAL_ERROR";
    const errorMessage =
      executionError instanceof Error
        ? executionError.message
        : String(executionError || "Erro desconhecido na execução do agente de IA");

    // Registra TODAS as falhas, incluindo AppError (403, 429, 400, etc.)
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
      errorCode,
      errorMessage,
      cacheHit: false,
      estimatedCostUsd: 0,
    });

    throw executionError;
  }
}

/**
 * Gera o dashboard analítico de observabilidade de IA (P50/P95/P99, cache hits/misses,
 * custos por agente/modelo e alertas operacionais vinculados a escola, modelo e agente).
 */
export async function getAiObservabilityDashboard(params?: {
  schoolId?: string | null;
  windowDays?: number;
}): Promise<AiObservabilityDashboard> {
  const windowDays = Math.min(90, Math.max(1, Number(params?.windowDays) || 30));
  const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);
  const schoolFilter = params?.schoolId ? { schoolId: params.schoolId } : {};

  const logs = await prisma.aiExecutionLog.findMany({
    where: {
      createdAt: { gte: since },
      ...schoolFilter,
    },
    select: {
      schoolId: true,
      agentName: true,
      model: true,
      promptTokens: true,
      completionTokens: true,
      latencyMs: true,
      status: true,
      errorCode: true,
      cacheHit: true,
      estimatedCostUsd: true,
    },
    orderBy: { createdAt: "desc" },
    take: 5000,
  });

  const usdToBrl = getUsdToBrlRate();
  let successCount = 0;
  let errorCount = 0;
  let cacheHits = 0;
  let cacheMisses = 0;
  let totalPromptTokens = 0;
  let totalCompletionTokens = 0;
  let totalCostUsd = 0;
  let promptInjectionBlocks = 0;
  const allLatencies: number[] = [];

  const buckets = new Map<
    string,
    {
      agentName: string;
      model: string;
      schoolId: string | null;
      executions: number;
      errorCount: number;
      cacheHits: number;
      costUsd: number;
      latencies: number[];
    }
  >();

  for (const log of logs) {
    allLatencies.push(log.latencyMs);
    totalPromptTokens += log.promptTokens;
    totalCompletionTokens += log.completionTokens;

    const rowCost =
      log.estimatedCostUsd > 0
        ? log.estimatedCostUsd
        : calculateEstimatedAiCost(
            log.model,
            log.promptTokens,
            log.completionTokens
          ).costUsd;
    totalCostUsd += rowCost;

    if (log.status === "SUCCESS") successCount++;
    else errorCount++;

    if (log.errorCode === "FORBIDDEN") {
      promptInjectionBlocks++;
    }

    if (log.cacheHit) cacheHits++;
    else cacheMisses++;

    const key = `${log.agentName}::${log.model}`;
    const bucket = buckets.get(key) || {
      agentName: log.agentName,
      model: log.model,
      schoolId: log.schoolId ?? null,
      executions: 0,
      errorCount: 0,
      cacheHits: 0,
      costUsd: 0,
      latencies: [],
    };
    bucket.executions++;
    if (log.status === "ERROR") bucket.errorCount++;
    if (log.cacheHit) bucket.cacheHits++;
    bucket.costUsd += rowCost;
    bucket.latencies.push(log.latencyMs);
    buckets.set(key, bucket);
  }

  const alerts: AiObservabilityAlert[] = [];
  const byAgentAndModel = Array.from(buckets.values()).map((b) => {
    const latency = computeLatencyPercentiles(b.latencies);
    const errorRatePct =
      b.executions > 0
        ? Number(((b.errorCount / b.executions) * 100).toFixed(2))
        : 0;
    const cacheHitRatePct =
      b.executions > 0
        ? Number(((b.cacheHits / b.executions) * 100).toFixed(2))
        : 0;

    if (b.executions >= 3 && errorRatePct >= 15) {
      alerts.push({
        severity: errorRatePct >= 30 ? "CRITICAL" : "WARNING",
        type: "HIGH_ERROR_RATE",
        schoolId: params?.schoolId ?? b.schoolId,
        agentName: b.agentName,
        model: b.model,
        value: errorRatePct,
        threshold: 15,
        message: `Taxa de erro elevada (${errorRatePct}%) no agente ${b.agentName} (${b.model}).`,
      });
    }

    if (b.executions >= 3 && latency.p95Ms >= 8000) {
      alerts.push({
        severity: latency.p95Ms >= 15000 ? "CRITICAL" : "WARNING",
        type: "HIGH_P95_LATENCY",
        schoolId: params?.schoolId ?? b.schoolId,
        agentName: b.agentName,
        model: b.model,
        value: latency.p95Ms,
        threshold: 8000,
        message: `Latência P95 elevada (${latency.p95Ms}ms) no agente ${b.agentName} (${b.model}).`,
      });
    }

    return {
      agentName: b.agentName,
      model: b.model,
      executions: b.executions,
      errorCount: b.errorCount,
      errorRatePct,
      cacheHits: b.cacheHits,
      cacheHitRatePct,
      estimatedCostUsd: Number(b.costUsd.toFixed(6)),
      latency,
    };
  });

  if (promptInjectionBlocks > 0) {
    alerts.push({
      severity: "WARNING",
      type: "PROMPT_INJECTION_BLOCKED",
      schoolId: params?.schoolId ?? null,
      agentName: "all",
      model: "all",
      value: promptInjectionBlocks,
      threshold: 1,
      message: `${promptInjectionBlocks} tentativa(s) bloqueada(s) por violação de escopo ou prompt injection.`,
    });
  }

  const executions = logs.length;
  return {
    windowDays,
    schoolId: params?.schoolId ?? null,
    totals: {
      executions,
      successCount,
      errorCount,
      errorRatePct:
        executions > 0 ? Number(((errorCount / executions) * 100).toFixed(2)) : 0,
      cacheHits,
      cacheMisses,
      cacheHitRatePct:
        executions > 0 ? Number(((cacheHits / executions) * 100).toFixed(2)) : 0,
      totalPromptTokens,
      totalCompletionTokens,
      estimatedCostUsd: Number(totalCostUsd.toFixed(6)),
      estimatedCostBrl: Number((totalCostUsd * usdToBrl).toFixed(4)),
    },
    latency: computeLatencyPercentiles(allLatencies),
    byAgentAndModel,
    alerts,
  };
}
