import { describe, it, expect, vi } from "vitest";
import jwt from "jsonwebtoken";
import { Role } from "@prisma/client";
import type { Request, Response, NextFunction } from "express";
import { auth, requireRole } from "../middlewares/auth.middleware";
import { assertSecurityConfiguration } from "../config/security";
import { essayController } from "../controllers/essay.controller";
import { noteController } from "../controllers/note.controller";
import { questionController } from "../controllers/question.controller";
import { streakController } from "../controllers/streak.controller";
import { adminSchoolController } from "../controllers/admin-school.controller";
import {
  computeDeterministicEmbedding,
  cosineSimilarity,
  findSimilarEnemQuestions,
  DETERMINISTIC_EMBEDDING_MODEL_NAME,
  DETERMINISTIC_VECTOR_DIMENSION,
} from "../ai/embeddings.service";

const JWT_SECRET = process.env.JWT_SECRET || "enem-super-secret-jwt-key-2026";

function signTestAccessToken(payload: {
  sub: string;
  email: string;
  role: "STUDENT" | "TEACHER" | "SCHOOL" | "ADMIN";
  schoolId?: string | null;
  type?: string;
}): string {
  return jwt.sign(
    {
      sub: payload.sub,
      email: payload.email,
      role: payload.role,
      schoolId: payload.schoolId ?? null,
      type: payload.type || "access",
    },
    JWT_SECRET,
    { expiresIn: "15m" }
  );
}

function createMockExpressContext(options: {
  headers?: Record<string, string>;
  params?: Record<string, string>;
  query?: Record<string, string>;
  body?: Record<string, unknown>;
  user?: Request["user"];
}) {
  const req = {
    headers: options.headers || {},
    params: options.params || {},
    query: options.query || {},
    body: options.body || {},
    user: options.user,
  } as unknown as Request;

  const state: { statusCode: number; jsonBody: any } = {
    statusCode: 200,
    jsonBody: null,
  };

  const res = {
    status(code: number) {
      state.statusCode = code;
      return this;
    },
    json(payload: any) {
      state.jsonBody = payload;
      return this;
    },
    setHeader() {
      return this;
    },
  } as unknown as Response;

  const next = vi.fn() as unknown as NextFunction;

  return { req, res, next, state };
}

describe("Minuto ENEM — Segurança Multi-Tenant (RBAC), Controllers e Embeddings Semânticos", () => {
  const studentToken = signTestAccessToken({
    sub: "student-integration-01",
    email: "aluno@escola-a.com",
    role: "STUDENT",
    schoolId: "school-a",
  });

  const teacherToken = signTestAccessToken({
    sub: "teacher-integration-01",
    email: "prof@escola-a.com",
    role: "TEACHER",
    schoolId: "school-a",
  });

  const schoolToken = signTestAccessToken({
    sub: "school-integration-01",
    email: "coord@escola-a.com",
    role: "SCHOOL",
    schoolId: "school-a",
  });

  const refreshToken = signTestAccessToken({
    sub: "student-integration-01",
    email: "aluno@escola-a.com",
    role: "STUDENT",
    type: "refresh",
  });

  describe("1. Autenticação JWT e Rejeição de Refresh Token em Rotas Protegidas", () => {
    it("bloqueia requisição sem Authorization header com 401", () => {
      const { req, res, next, state } = createMockExpressContext({});
      auth(req, res, next);
      expect(state.statusCode).toBe(401);
      expect(state.jsonBody.error).toContain("Token");
      expect(next).not.toHaveBeenCalled();
    });

    it("bloqueia uso indevido de Refresh Token como Access Token com 401", () => {
      const { req, res, next, state } = createMockExpressContext({
        headers: { authorization: `Bearer ${refreshToken}` },
      });
      auth(req, res, next);
      expect(state.statusCode).toBe(401);
      expect(state.jsonBody.error).toContain("Access Token");
      expect(next).not.toHaveBeenCalled();
    });

    it("hidrata req.user com schoolId e role a partir de um Access Token válido", () => {
      const { req, res, next } = createMockExpressContext({
        headers: { authorization: `Bearer ${teacherToken}` },
      });
      auth(req, res, next);
      expect(next).toHaveBeenCalledTimes(1);
      expect(req.user?.id).toBe("teacher-integration-01");
      expect(req.user?.role).toBe(Role.TEACHER);
      expect(req.user?.schoolId).toBe("school-a");
    });
  });

  describe("2. Controle de Acesso por Papel (RBAC) e Isolamento FinOps Multi-Tenant", () => {
    it("impede que STUDENT acesse endpoints restritos a SCHOOL/ADMIN (ex.: /api/ai/usage/school) com 403", () => {
      const { req, res, next, state } = createMockExpressContext({
        headers: { authorization: `Bearer ${studentToken}` },
      });
      auth(req, res, next);

      const schoolOrAdminGuard = requireRole([Role.SCHOOL, Role.ADMIN]);
      const nextGuard = vi.fn();
      schoolOrAdminGuard(req, res, nextGuard);

      expect(state.statusCode).toBe(403);
      expect(state.jsonBody.error).toContain("Acesso negado");
      expect(nextGuard).not.toHaveBeenCalled();
    });

    it("impede que TEACHER ou SCHOOL acessem o ranking global FinOps B2B (/api/ai/usage/admin) com 403", () => {
      const adminOnlyGuard = requireRole([Role.ADMIN]);

      for (const token of [teacherToken, schoolToken]) {
        const { req, res, next, state } = createMockExpressContext({
          headers: { authorization: `Bearer ${token}` },
        });
        auth(req, res, next);
        const nextGuard = vi.fn();
        adminOnlyGuard(req, res, nextGuard);
        expect(state.statusCode).toBe(403);
        expect(nextGuard).not.toHaveBeenCalled();
      }
    });

    it("impede que STUDENT acione a pré-correção de redação por IA ou diagnóstico de turma restritos a TEACHER/SCHOOL/ADMIN", () => {
      const teacherSchoolAdminGuard = requireRole([
        Role.TEACHER,
        Role.SCHOOL,
        Role.ADMIN,
      ]);

      const { req, res, next, state } = createMockExpressContext({
        headers: { authorization: `Bearer ${studentToken}` },
      });
      auth(req, res, next);
      const nextGuard = vi.fn();
      teacherSchoolAdminGuard(req, res, nextGuard);

      expect(state.statusCode).toBe(403);
      expect(nextGuard).not.toHaveBeenCalled();
    });
  });

  describe("3. Busca Semântica Vetorial (Embeddings L2 / text-embedding-004) e Controllers Modularizados", () => {
    it("gera vetores determinísticos L2 normalizados (dim=128) com maior similaridade cossenoidal para conteúdos do mesmo domínio", () => {
      const vecEcologia1 = computeDeterministicEmbedding(
        "Biologia Ecologia cadeia alimentar ciclo do nitrogênio impactos ambientais eutrofização"
      );
      const vecEcologia2 = computeDeterministicEmbedding(
        "Biologia Ecologia eutrofização poluição de rios ciclo biogeoquímico nitrogênio"
      );
      const vecEletrodinamica = computeDeterministicEmbedding(
        "Física Eletrodinâmica circuito elétrico resistores em paralelo potência efeito Joule"
      );

      expect(vecEcologia1).toHaveLength(DETERMINISTIC_VECTOR_DIMENSION);
      const simSameDomain = cosineSimilarity(vecEcologia1, vecEcologia2);
      const simDiffDomain = cosineSimilarity(vecEcologia1, vecEletrodinamica);

      expect(simSameDomain).toBeGreaterThan(0.45);
      expect(simSameDomain).toBeGreaterThan(simDiffDomain);
    });

    it("recomenda questões similares da base auditada 2024–2026 via findSimilarEnemQuestions e questionController.getSimilarQuestions", async () => {
      const directResult = await findSimilarEnemQuestions({
        subject: "Química",
        topic: "Eletroquímica e Pilhas",
        queryText: "oxirredução potencial de redução pilha corrosão galvânica",
        limit: 3,
        preferGreenZone: true,
      });

      expect(directResult.matches.length).toBeGreaterThan(0);
      expect(directResult.matches.length).toBeLessThanOrEqual(3);
      expect(directResult.matches[0].similarityScore).toBeGreaterThan(0.3);
      expect(directResult.matches[0].sourceReference.length).toBeGreaterThan(3);

      const { req, res, state } = createMockExpressContext({
        params: { id: "audit-2025-101" },
        query: {
          subject: "Biologia",
          topic: "Ecologia e Impactos",
          limit: "3",
        },
      });

      await questionController.getSimilarQuestions(req, res);

      expect(state.statusCode).toBe(200);
      expect(state.jsonBody.embeddingModel).toBe(
        DETERMINISTIC_EMBEDDING_MODEL_NAME
      );
      expect(Array.isArray(state.jsonBody.matches)).toBe(true);
      expect(state.jsonBody.matches.length).toBeGreaterThan(0);
      expect(typeof state.jsonBody.matches[0].isPlayableQuestion).toBe(
        "boolean"
      );
    });

    it("consulta catálogo SISU via adminSchoolController.querySisuCatalog", async () => {
      const { req, res, state } = createMockExpressContext({
        query: { query: "Medicina", modality: "AC" },
      });

      await adminSchoolController.querySisuCatalog(req, res);
      expect(state.statusCode).toBe(200);
      expect(Array.isArray(state.jsonBody.courses)).toBe(true);
      expect(state.jsonBody.courses.length).toBeGreaterThan(0);
    });
  });

  describe("4. Anti-Falsificação de Identidade (Zero-Trust) e Boot Seguro em Produção", () => {
    it("ignora userId/studentId falsificados em body/query/params quando sem JWT válido (retorna 401)", async () => {
      const essayCtx = createMockExpressContext({
        body: { userId: "vitima-01", studentId: "vitima-01", taskId: "task-1" },
      });
      await essayController.submit(essayCtx.req, essayCtx.res);
      expect(essayCtx.state.statusCode).toBe(401);

      const questionCtx = createMockExpressContext({
        body: { userId: "vitima-01", questionId: "q-1", selectedAnswer: 0 },
      });
      await questionController.answer(questionCtx.req, questionCtx.res);
      expect(questionCtx.state.statusCode).toBe(401);

      const noteCtx = createMockExpressContext({
        query: { userId: "vitima-01" },
      });
      await noteController.list(noteCtx.req, noteCtx.res);
      expect(noteCtx.state.statusCode).toBe(401);

      const streakCtx = createMockExpressContext({
        params: { userId: "vitima-01" },
      });
      await streakController.getWeekly(streakCtx.req, streakCtx.res);
      expect(streakCtx.state.statusCode).toBe(401);
    });

    it("bloqueia STUDENT tentando consultar estatísticas de outro usuário via :userId com 403", async () => {
      const ctx = createMockExpressContext({
        headers: { authorization: `Bearer ${studentToken}` },
        params: { userId: "outro-aluno-99" },
      });

      await questionController.stats(ctx.req, ctx.res);
      expect(ctx.state.statusCode).toBe(403);
    });

    it("recusa boot em NODE_ENV=production quando JWT_SECRET ou CORS_ORIGIN são inseguros", () => {
      const prevEnv = process.env.NODE_ENV;
      const prevJwt = process.env.JWT_SECRET;
      const prevCors = process.env.CORS_ORIGIN;

      try {
        process.env.NODE_ENV = "production";
        delete process.env.JWT_SECRET;
        process.env.CORS_ORIGIN = "https://app.minutoenem.com.br";
        expect(() => assertSecurityConfiguration()).toThrow(/JWT_SECRET/);

        process.env.JWT_SECRET =
          "segredo-producao-muito-forte-com-mais-de-32-caracteres";
        process.env.CORS_ORIGIN = "*";
        expect(() => assertSecurityConfiguration()).toThrow(/CORS_ORIGIN/);

        process.env.CORS_ORIGIN = "https://app.minutoenem.com.br";
        expect(() => assertSecurityConfiguration()).not.toThrow();
      } finally {
        process.env.NODE_ENV = prevEnv;
        if (prevJwt !== undefined) process.env.JWT_SECRET = prevJwt;
        else delete process.env.JWT_SECRET;
        if (prevCors !== undefined) process.env.CORS_ORIGIN = prevCors;
        else delete process.env.CORS_ORIGIN;
      }
    });
  });
});
