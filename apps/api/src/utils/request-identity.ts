import type { Request } from "express";
import jwt from "jsonwebtoken";
import { Role } from "@prisma/client";
import type { JwtPayloadData } from "@minuto-enem/shared";
import { prisma } from "../lib/prisma";
import { AppError } from "../errors/AppError";
import { getJwtSecret } from "../config/security";

export interface AuthenticatedActor {
  id: string;
  email: string;
  role: Role;
  schoolId?: string | null;
}

/**
 * Resolve a identidade EXCLUSIVAMENTE a partir do JWT verificado.
 * Nunca lê `userId`/`studentId` de body, query ou params (Zero-Trust).
 *
 * Usa `req.user` quando o middleware `auth` já rodou; caso contrário,
 * verifica o header `Authorization: Bearer <access token>` diretamente.
 */
export function resolveAuthenticatedActor(
  req: Request
): AuthenticatedActor | null {
  if (req.user?.id) {
    return req.user as AuthenticatedActor;
  }

  const header = req.headers?.authorization;
  if (!header) return null;

  const [scheme, token] = header.split(" ");
  if (!token || !/^Bearer$/i.test(scheme || "")) return null;

  try {
    const decoded = jwt.verify(token, getJwtSecret()) as JwtPayloadData & {
      type?: string;
      schoolId?: string | null;
    };
    if (decoded.type && decoded.type !== "access") {
      return null;
    }
    const actor: AuthenticatedActor = {
      id: decoded.sub,
      email: decoded.email,
      role: decoded.role as Role,
      schoolId: decoded.schoolId ?? null,
    };
    req.user = actor;
    return actor;
  } catch {
    return null;
  }
}

/** Retorna o ID do usuário autenticado ou `undefined` (rotas com login opcional). */
export function resolveAuthenticatedUserId(req: Request): string | undefined {
  return resolveAuthenticatedActor(req)?.id;
}

/** Retorna o usuário autenticado ou lança 401. */
export function requireAuthenticatedActor(req: Request): AuthenticatedActor {
  const actor = resolveAuthenticatedActor(req);
  if (!actor) {
    throw new AppError("Não autenticado. Faça login para continuar.", 401);
  }
  return actor;
}

export function requireAuthenticatedUserId(req: Request): string {
  return requireAuthenticatedActor(req).id;
}

/**
 * Resolve qual usuário deve ser consultado quando a rota aceita um ID explícito
 * (ex.: `GET /questions/stats/:userId`), aplicando isolamento multi-tenant:
 *
 * - Sem ID explícito ou ID igual ao próprio → o próprio usuário.
 * - STUDENT → só pode consultar a si mesmo (403).
 * - TEACHER → só alunos matriculados em turmas que ele leciona.
 * - SCHOOL → só usuários da mesma escola.
 * - ADMIN da plataforma (sem escola) → qualquer usuário; ADMIN vinculado a escola → só a própria escola.
 */
export async function resolveScopedTargetUserId(
  req: Request,
  explicitUserId?: string | null
): Promise<string> {
  const actor = requireAuthenticatedActor(req);
  const targetId = String(explicitUserId || "").trim();

  if (!targetId || targetId === actor.id) {
    return actor.id;
  }

  if (actor.role === Role.STUDENT) {
    throw new AppError(
      "Você só pode consultar os seus próprios dados.",
      403
    );
  }

  const target = await prisma.user.findUnique({
    where: { id: targetId },
    select: { id: true, schoolId: true },
  });
  if (!target) {
    throw new AppError("Usuário não encontrado.", 404);
  }

  let actorSchoolId = actor.schoolId ?? null;
  if (actorSchoolId === null && actor.role !== Role.TEACHER) {
    const actorRecord = await prisma.user.findUnique({
      where: { id: actor.id },
      select: { schoolId: true },
    });
    actorSchoolId = actorRecord?.schoolId ?? null;
  }

  if (actor.role === Role.ADMIN) {
    if (!actorSchoolId || actorSchoolId === target.schoolId) {
      return target.id;
    }
    throw new AppError(
      "Você não tem permissão para consultar usuários de outra instituição.",
      403
    );
  }

  if (actor.role === Role.SCHOOL) {
    if (actorSchoolId && actorSchoolId === target.schoolId) {
      return target.id;
    }
    throw new AppError(
      "Você não tem permissão para consultar usuários de outra instituição.",
      403
    );
  }

  if (actor.role === Role.TEACHER) {
    const sharedClassrooms = await prisma.classroom.count({
      where: {
        teacherId: actor.id,
        students: { some: { id: target.id } },
      },
    });
    if (sharedClassrooms > 0) {
      return target.id;
    }
    throw new AppError(
      "Você só pode consultar alunos das suas turmas.",
      403
    );
  }

  throw new AppError("Acesso negado.", 403);
}
