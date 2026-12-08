import crypto from "crypto";
import { Request, Response, NextFunction } from "express";
import { AppError, normalizeToAppError } from "../errors/AppError";

export interface StandardErrorBody {
  code: string;
  message: string;
  error: string;
  details?: unknown;
  requestId: string;
}

export function buildStandardErrorBody(
  appErr: AppError,
  requestId: string
): StandardErrorBody {
  const isProd = process.env.NODE_ENV === "production";
  const isServerFault = appErr.statusCode >= 500 || !appErr.isOperational;

  const safeMessage =
    isProd && isServerFault
      ? "Erro interno do servidor."
      : appErr.message || "Erro interno do servidor.";

  const payload: StandardErrorBody = {
    code: appErr.code,
    message: safeMessage,
    error: safeMessage,
    requestId,
  };

  if (appErr.details !== undefined && !(isProd && isServerFault)) {
    payload.details = appErr.details;
  }

  return payload;
}

export function sendStandardErrorResponse(
  error: unknown,
  req: Request,
  res: Response
): Response {
  const requestId = req.requestId || crypto.randomUUID();
  const normalized = normalizeToAppError(error);
  if (normalized.statusCode >= 500 && process.env.NODE_ENV !== "test") {
    console.error(`[API Error][requestId=${requestId}]:`, error);
  }
  return res
    .status(normalized.statusCode)
    .json(buildStandardErrorBody(normalized, requestId));
}

export function globalErrorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): Response {
  return sendStandardErrorResponse(err, req, res);
}
