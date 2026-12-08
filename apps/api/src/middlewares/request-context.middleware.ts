import crypto from "crypto";
import { Request, Response, NextFunction } from "express";

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}

const SAFE_REQUEST_ID_REGEX = /^[A-Za-z0-9._-]{8,128}$/;

export function requestContextMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const incomingHeader = req.headers["x-request-id"];
  const candidate = Array.isArray(incomingHeader)
    ? incomingHeader[0]
    : incomingHeader;

  const requestId =
    typeof candidate === "string" && SAFE_REQUEST_ID_REGEX.test(candidate.trim())
      ? candidate.trim()
      : crypto.randomUUID();

  req.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);
  next();
}
