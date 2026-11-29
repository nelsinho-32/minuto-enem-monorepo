import path from "path";
import dotenv from "dotenv";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";

// Silencia avisos internos de deprecação do Vercel AI SDK no terminal da API
(globalThis as any).AI_SDK_LOG_WARNINGS = false;

// Garante que as variáveis de apps/api/.env estejam carregadas mesmo se provider.ts for importado primeiro
if (
  !process.env.AI_API_KEY &&
  !process.env.GEMINI_API_KEY &&
  !process.env.GOOGLE_GENERATIVE_AI_API_KEY
) {
  dotenv.config({ path: path.resolve(__dirname, "../../.env") });
  dotenv.config({ path: path.resolve(__dirname, "../../../.env") });
  dotenv.config();
}

export type SupportedAiProvider = "google" | "openai";

const DEFAULT_MODELS: Record<SupportedAiProvider, string> = {
  google: "gemini-3.6-flash",
  openai: "gpt-4o-mini",
};

/**
 * Cadeia ordenada de modelos Gemini rápidos e estáveis para fallback automático
 * caso um modelo específico apresente pico de demanda ou timeout.
 */
export const GOOGLE_FALLBACK_MODELS = [
  "gemini-3.6-flash",
  "gemini-3.5-flash",
  "gemini-4-hydrogen",
  "gemini-3.1-flash-lite",
] as const;

const RETIRED_OR_SLOW_GOOGLE_MODEL_MAP: Record<string, string> = {
  "gemini-2.5-flash": "gemini-3.6-flash",
  "gemini-2.0-flash": "gemini-3.6-flash",
  "gemini-1.5-flash": "gemini-3.6-flash",
  "gemini-3.8-flash": "gemini-3.6-flash",
  "gemini-3.7-flash": "gemini-3.6-flash",
  "gemini-2.5-pro": "gemini-3.6-flash",
  "gemini-1.5-pro": "gemini-3.6-flash",
};

/**
 * Resolve o provedor de IA configurado via variável de ambiente `AI_PROVIDER` ("google" | "openai").
 */
export function getAiProviderName(): SupportedAiProvider {
  const raw = (process.env.AI_PROVIDER || "google").trim().toLowerCase();
  if (raw === "openai") return "openai";
  return "google";
}

/**
 * Resolve a chave de API configurada para o provedor de IA.
 * Suporta `AI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`, `GEMINI_API_KEY` e `OPENAI_API_KEY`.
 */
export function getAiApiKey(
  provider: SupportedAiProvider = getAiProviderName()
): string {
  if (process.env.AI_API_KEY && process.env.AI_API_KEY.trim().length > 0) {
    return process.env.AI_API_KEY.trim();
  }
  if (provider === "google") {
    if (
      process.env.GOOGLE_GENERATIVE_AI_API_KEY &&
      process.env.GOOGLE_GENERATIVE_AI_API_KEY.trim().length > 0
    ) {
      return process.env.GOOGLE_GENERATIVE_AI_API_KEY.trim();
    }
    if (
      process.env.GEMINI_API_KEY &&
      process.env.GEMINI_API_KEY.trim().length > 0
    ) {
      return process.env.GEMINI_API_KEY.trim();
    }
  }
  if (provider === "openai" && process.env.OPENAI_API_KEY) {
    return process.env.OPENAI_API_KEY.trim();
  }
  return "";
}

/**
 * Indica se há uma chave de API configurada para execução real de modelos de IA.
 * Em execuções automatizadas do Vitest, evita consumir créditos reais a menos que `AI_LIVE_EVALS=true`.
 */
export function isAiConfigured(): boolean {
  if (process.env.VITEST && process.env.AI_LIVE_EVALS !== "true") {
    return false;
  }
  return getAiApiKey().length > 0;
}

/**
 * Normaliza o nome do modelo, migrando automaticamente modelos legados ou instáveis para `gemini-3.6-flash`.
 */
function normalizeModelName(
  provider: SupportedAiProvider,
  rawModelName: string
): string {
  const trimmed = rawModelName.trim();
  if (
    provider === "google" &&
    RETIRED_OR_SLOW_GOOGLE_MODEL_MAP[trimmed.toLowerCase()]
  ) {
    return RETIRED_OR_SLOW_GOOGLE_MODEL_MAP[trimmed.toLowerCase()];
  }
  return trimmed;
}

/**
 * Retorna o identificador do modelo padrão ou customizado.
 */
export function getDefaultModelName(
  provider: SupportedAiProvider = getAiProviderName(),
  overrideModel?: string
): string {
  if (overrideModel && overrideModel.trim().length > 0) {
    return normalizeModelName(provider, overrideModel);
  }
  if (
    process.env.AI_MODEL_DEFAULT &&
    process.env.AI_MODEL_DEFAULT.trim().length > 0
  ) {
    return normalizeModelName(provider, process.env.AI_MODEL_DEFAULT);
  }
  return DEFAULT_MODELS[provider];
}

/**
 * Instancia o LanguageModel do Vercel AI SDK de acordo com `AI_PROVIDER` e `AI_API_KEY`.
 */
export function getAiModel(overrideModel?: string): {
  model: LanguageModel;
  modelName: string;
  provider: SupportedAiProvider;
} {
  const provider = getAiProviderName();
  const apiKey = getAiApiKey(provider);
  const modelName = getDefaultModelName(provider, overrideModel);

  if (provider === "openai") {
    const openai = createOpenAI({ apiKey });
    return {
      model: openai(modelName),
      modelName,
      provider,
    };
  }

  const google = createGoogleGenerativeAI({ apiKey });
  return {
    model: google(modelName),
    modelName,
    provider,
  };
}

/**
 * Executa uma chamada ao modelo de IA com timeout por tentativa e fallback automático
 * entre os modelos Gemini disponíveis (`gemini-3.6-flash` -> `gemini-3.5-flash` -> `gemini-4-hydrogen` -> `gemini-3.1-flash-lite`).
 */
export async function executeWithModelFallback<T>(
  runner: (ctx: {
    model: LanguageModel;
    modelName: string;
    abortSignal: AbortSignal;
  }) => Promise<T>,
  timeoutMs = 22_000
): Promise<{ data: T; usedModelName: string }> {
  const provider = getAiProviderName();
  const primaryModel = getDefaultModelName(provider);

  const candidates =
    provider === "google"
      ? Array.from(new Set([primaryModel, ...GOOGLE_FALLBACK_MODELS]))
      : [primaryModel];

  let lastError: unknown;

  for (const candidateName of candidates) {
    const apiKey = getAiApiKey(provider);
    const model =
      provider === "openai"
        ? createOpenAI({ apiKey })(candidateName)
        : createGoogleGenerativeAI({ apiKey })(candidateName);

    try {
      const abortSignal = AbortSignal.timeout(timeoutMs);
      const data = await runner({
        model,
        modelName: candidateName,
        abortSignal,
      });
      return { data, usedModelName: candidateName };
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error("Falha ao comunicar com os modelos de IA configurados.");
}
