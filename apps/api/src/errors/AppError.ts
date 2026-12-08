import { ZodError, type ZodIssue } from "zod";

export type AppErrorCode =
  | "BAD_REQUEST"
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "PAYLOAD_TOO_LARGE"
  | "UNPROCESSABLE_ENTITY"
  | "RATE_LIMITED"
  | "EXTERNAL_PROVIDER_ERROR"
  | "INTERNAL_ERROR";

export interface AppErrorOptions {
  code?: AppErrorCode;
  details?: unknown;
  isOperational?: boolean;
  cause?: unknown;
}

export function defaultCodeForStatus(statusCode: number): AppErrorCode {
  switch (statusCode) {
    case 400:
      return "BAD_REQUEST";
    case 401:
      return "UNAUTHORIZED";
    case 403:
      return "FORBIDDEN";
    case 404:
      return "NOT_FOUND";
    case 409:
      return "CONFLICT";
    case 413:
      return "PAYLOAD_TOO_LARGE";
    case 422:
      return "UNPROCESSABLE_ENTITY";
    case 429:
      return "RATE_LIMITED";
    case 502:
    case 503:
    case 504:
      return "EXTERNAL_PROVIDER_ERROR";
    default:
      return statusCode >= 500 ? "INTERNAL_ERROR" : "BAD_REQUEST";
  }
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: AppErrorCode;
  public readonly details?: unknown;
  public readonly isOperational: boolean;

  constructor(message: string, statusCode = 400, options: AppErrorOptions = {}) {
    super(message);
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.code = options.code ?? defaultCodeForStatus(statusCode);
    this.details = options.details;
    this.isOperational = options.isOperational ?? statusCode < 500;
    if (options.cause !== undefined) {
      (this as Error & { cause?: unknown }).cause = options.cause;
    }
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class BadRequestError extends AppError {
  constructor(message = "Requisição inválida.", details?: unknown) {
    super(message, 400, { code: "BAD_REQUEST", details, isOperational: true });
  }
}

export class ValidationError extends AppError {
  constructor(message = "Dados de entrada inválidos.", details?: unknown) {
    super(message, 400, {
      code: "VALIDATION_ERROR",
      details,
      isOperational: true,
    });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Usuário não autenticado.", details?: unknown) {
    super(message, 401, { code: "UNAUTHORIZED", details, isOperational: true });
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Acesso negado para este recurso.", details?: unknown) {
    super(message, 403, { code: "FORBIDDEN", details, isOperational: true });
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Recurso não encontrado.", details?: unknown) {
    super(message, 404, { code: "NOT_FOUND", details, isOperational: true });
  }
}

export class ConflictError extends AppError {
  constructor(message = "Conflito de estado com registro existente.", details?: unknown) {
    super(message, 409, { code: "CONFLICT", details, isOperational: true });
  }
}

export class UnprocessableEntityError extends AppError {
  constructor(message = "Não foi possível processar a entidade enviada.", details?: unknown) {
    super(message, 422, {
      code: "UNPROCESSABLE_ENTITY",
      details,
      isOperational: true,
    });
  }
}

export class RateLimitError extends AppError {
  constructor(message = "Limite de requisições atingido. Tente novamente em instantes.", details?: unknown) {
    super(message, 429, { code: "RATE_LIMITED", details, isOperational: true });
  }
}

export class InternalServerError extends AppError {
  constructor(message = "Erro interno do servidor.", cause?: unknown) {
    super(message, 500, {
      code: "INTERNAL_ERROR",
      isOperational: false,
      cause,
    });
  }
}

export function isZodLikeError(error: unknown): error is ZodError | { issues: ZodIssue[] } {
  if (error instanceof ZodError) return true;
  return Boolean(
    error &&
      typeof error === "object" &&
      "issues" in error &&
      Array.isArray((error as { issues?: unknown }).issues)
  );
}

export function getErrorMessage(error: unknown, fallback = "Erro inesperado."): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  if (typeof error === "string" && error.trim()) {
    return error.trim();
  }
  return fallback;
}

export function normalizeToAppError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }

  if (isZodLikeError(error)) {
    const formattedIssues = error.issues.map((issue) => ({
      path: Array.isArray(issue.path) ? issue.path.join(".") : "",
      message: issue.message,
      code: issue.code,
    }));
    const firstMessage = formattedIssues[0]?.message || "Dados de entrada inválidos.";
    return new ValidationError(firstMessage, formattedIssues);
  }

  if (error && typeof error === "object") {
    const candidate = error as {
      statusCode?: unknown;
      status?: unknown;
      code?: unknown;
      message?: unknown;
    };

    // Prisma unique constraint (P2002) ou registro não encontrado (P2025)
    if (candidate.code === "P2002") {
      return new ConflictError("Registro duplicado para campo único.");
    }
    if (candidate.code === "P2025") {
      return new NotFoundError("Registro solicitado não foi encontrado.");
    }

    const numericStatus =
      typeof candidate.statusCode === "number"
        ? candidate.statusCode
        : typeof candidate.status === "number"
          ? candidate.status
          : undefined;

    if (numericStatus && numericStatus >= 400 && numericStatus < 500) {
      return new AppError(
        typeof candidate.message === "string" && candidate.message
          ? candidate.message
          : "Requisição inválida.",
        numericStatus
      );
    }
  }

  const isProd = process.env.NODE_ENV === "production";
  const safeMessage = isProd
    ? "Erro interno do servidor."
    : getErrorMessage(error, "Erro interno do servidor.");

  return new InternalServerError(safeMessage, error);
}
