import { Request, Response, NextFunction } from "express";
import type { ZodTypeAny } from "zod";
import { normalizeToAppError } from "../errors/AppError";

export function validateBody<TSchema extends ZodTypeAny>(schema: TSchema) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return next(normalizeToAppError(parsed.error));
    }
    req.body = parsed.data;
    next();
  };
}

export function validateQuery<TSchema extends ZodTypeAny>(schema: TSchema) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.query ?? {});
    if (!parsed.success) {
      return next(normalizeToAppError(parsed.error));
    }
    Object.assign(req.query, parsed.data);
    next();
  };
}

export function validateParams<TSchema extends ZodTypeAny>(schema: TSchema) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.params ?? {});
    if (!parsed.success) {
      return next(normalizeToAppError(parsed.error));
    }
    Object.assign(req.params, parsed.data);
    next();
  };
}
