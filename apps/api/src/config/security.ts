/**
 * Configuração central de segredos e políticas de segurança da API.
 *
 * - Em produção (`NODE_ENV=production`), `JWT_SECRET` é obrigatório e precisa ter
 *   pelo menos 32 caracteres; caso contrário a API se recusa a iniciar.
 * - Em desenvolvimento/testes, um segredo local é usado com aviso no console.
 *   Esse valor é público (está no repositório) e NUNCA deve ser usado em produção.
 */

const DEV_ONLY_JWT_SECRET = "enem-super-secret-jwt-key-2026";
const MIN_PRODUCTION_SECRET_LENGTH = 32;

let devFallbackWarned = false;

export function isProductionEnvironment(): boolean {
  return (process.env.NODE_ENV || "").trim().toLowerCase() === "production";
}

export function getJwtSecret(): string {
  const configured = (process.env.JWT_SECRET || "").trim();

  if (configured) {
    if (
      isProductionEnvironment() &&
      configured.length < MIN_PRODUCTION_SECRET_LENGTH
    ) {
      throw new Error(
        `[Security] JWT_SECRET precisa ter pelo menos ${MIN_PRODUCTION_SECRET_LENGTH} caracteres em produção.`
      );
    }
    return configured;
  }

  if (isProductionEnvironment()) {
    throw new Error(
      "[Security] JWT_SECRET não configurado. Defina um segredo forte antes de iniciar a API em produção."
    );
  }

  if (!devFallbackWarned && !process.env.VITEST) {
    devFallbackWarned = true;
    console.warn(
      "⚠️ [Security] JWT_SECRET ausente — usando segredo local de desenvolvimento. Nunca use isso em produção."
    );
  }
  return DEV_ONLY_JWT_SECRET;
}

export function getJwtRefreshSecret(): string {
  const configured = (process.env.JWT_REFRESH_SECRET || "").trim();
  if (configured) {
    if (
      isProductionEnvironment() &&
      configured.length < MIN_PRODUCTION_SECRET_LENGTH
    ) {
      throw new Error(
        `[Security] JWT_REFRESH_SECRET precisa ter pelo menos ${MIN_PRODUCTION_SECRET_LENGTH} caracteres em produção.`
      );
    }
    return configured;
  }
  return `${getJwtSecret()}-refresh`;
}

/**
 * Valida na inicialização todas as configurações críticas de segurança.
 * Lança erro (impedindo o boot) quando algo obrigatório falta em produção.
 */
export function assertSecurityConfiguration(): void {
  getJwtSecret();
  getJwtRefreshSecret();

  if (isProductionEnvironment()) {
    const rawCors = (process.env.CORS_ORIGIN || "").trim();
    if (!rawCors || rawCors === "*") {
      throw new Error(
        "[Security] CORS_ORIGIN precisa listar as origens permitidas em produção (ex.: https://app.minutoenem.com.br). O valor '*' não é aceito."
      );
    }
  }
}
