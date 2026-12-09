import { Request, Response, NextFunction } from "express";
import {
  hasAllCapabilities,
  hasAnyCapability,
  type Capability,
} from "@minuto-enem/shared";

/**
 * Middleware central baseado em capacidades (`Capability`) para rotas Express.
 * Garante que a API seja sempre a única autoridade de autorização.
 */
export function requireCapability(
  required: Capability | Capability[]
) {
  const requiredList = Array.isArray(required) ? required : [required];

  return (req: Request, res: Response, next: NextFunction): Response | void => {
    if (!req.user) {
      return res.status(401).json({
        code: "UNAUTHORIZED",
        message: "Usuário não autenticado.",
        error: "Usuário não autenticado.",
      });
    }

    if (!hasAllCapabilities(req.user.role, requiredList)) {
      return res.status(403).json({
        code: "FORBIDDEN",
        message: `Acesso negado. Requer capacidade: ${requiredList.join(", ")}.`,
        error: `Acesso negado. Requer capacidade: ${requiredList.join(", ")}.`,
      });
    }

    return next();
  };
}

export function requireAnyCapability(allowed: Capability[]) {
  return (req: Request, res: Response, next: NextFunction): Response | void => {
    if (!req.user) {
      return res.status(401).json({
        code: "UNAUTHORIZED",
        message: "Usuário não autenticado.",
        error: "Usuário não autenticado.",
      });
    }

    if (!hasAnyCapability(req.user.role, allowed)) {
      return res.status(403).json({
        code: "FORBIDDEN",
        message: `Acesso negado. Requer uma das capacidades: ${allowed.join(", ")}.`,
        error: `Acesso negado. Requer uma das capacidades: ${allowed.join(", ")}.`,
      });
    }

    return next();
  };
}
