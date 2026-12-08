import { Request, Response } from "express";
import { Role } from "@prisma/client";
import { ZodError } from "zod";
import {
  StudentTutorRequestSchema,
  UpdateSchoolAiQuotaSchema,
} from "@minuto-enem/shared";
import { AppError } from "../errors/AppError";
import { prisma } from "../lib/prisma";
import { runStudentTutorAgent } from "../ai/agents/tutor.agent";
import {
  generateClassroomIntervention,
  generateSchoolWeeklyDigest,
} from "../ai/agents/pedagogical-analyst.agent";
import { aiQuotaService } from "../ai/quota.service";
import { getAiObservabilityDashboard } from "../ai/observability";
import { sendStandardErrorResponse } from "../middlewares/error-handler.middleware";

export class AiController {
  private handleError(error: unknown, req: Request, res: Response): Response {
    return sendStandardErrorResponse(error, req, res);
  }

  /**
   * POST /api/ai/tutor
   * Consulta o Agente Tutor Socrático do Aluno com Tool Calling conectado aos serviços reais.
   * Isolamento estrito: o userId vem sempre do token JWT verificado em `req.user.id`.
   */
  async askTutor(req: Request, res: Response): Promise<Response> {
    try {
      const authenticatedUserId = req.user?.id;
      if (!authenticatedUserId) {
        throw new AppError(
          "Não autenticado. Faça login para consultar o Tutor Socrático.",
          401
        );
      }

      const parsedRequest = StudentTutorRequestSchema.parse(req.body || {});

      const userRecord = await prisma.user.findUnique({
        where: { id: authenticatedUserId },
        select: { id: true, role: true, schoolId: true },
      });

      const response = await runStudentTutorAgent({
        authenticatedUserId,
        schoolId: userRecord?.schoolId ?? null,
        role: userRecord?.role || req.user?.role || "STUDENT",
        request: parsedRequest,
      });

      return res.status(200).json(response);
    } catch (error) {
      return this.handleError(error, req, res);
    }
  }

  /**
   * POST /api/ai/classrooms/:id/intervention
   * Gera diagnóstico pedagógico da turma (resumo executivo, 3 gargalos, alunos em risco e questões sugeridas).
   */
  async classroomIntervention(req: Request, res: Response): Promise<Response> {
    try {
      const authenticatedUserId = req.user?.id;
      if (!authenticatedUserId) {
        throw new AppError("Não autenticado.", 401);
      }

      const classroomId = String(req.params.id || "").trim();
      const userRecord = await prisma.user.findUnique({
        where: { id: authenticatedUserId },
        select: { id: true, role: true, schoolId: true },
      });

      if (!userRecord) {
        throw new AppError("Usuário não encontrado.", 401);
      }

      const result = await generateClassroomIntervention(classroomId, {
        userId: userRecord.id,
        role: userRecord.role as Role,
        schoolId: userRecord.schoolId,
      });

      return res.status(200).json(result);
    } catch (error) {
      return this.handleError(error, req, res);
    }
  }

  /**
   * POST /api/ai/school/weekly-digest
   * Gera resumo semanal executivo para a gestão da escola e rascunho de aviso para o mural.
   */
  async schoolWeeklyDigest(req: Request, res: Response): Promise<Response> {
    try {
      const authenticatedUserId = req.user?.id;
      if (!authenticatedUserId) {
        throw new AppError("Não autenticado.", 401);
      }

      const userRecord = await prisma.user.findUnique({
        where: { id: authenticatedUserId },
        select: { id: true, role: true, schoolId: true },
      });

      if (!userRecord) {
        throw new AppError("Usuário não encontrado.", 401);
      }

      let targetSchoolId =
        userRecord.role === Role.ADMIN
          ? (req.body?.schoolId as string | undefined) || userRecord.schoolId || ""
          : userRecord.schoolId || "";

      if (!targetSchoolId && userRecord.role === Role.ADMIN) {
        const firstSchool = await prisma.school.findFirst({
          select: { id: true },
          orderBy: { createdAt: "asc" },
        });
        targetSchoolId = firstSchool?.id || "";
      }

      const result = await generateSchoolWeeklyDigest(targetSchoolId, {
        userId: userRecord.id,
        role: userRecord.role as Role,
        schoolId: userRecord.schoolId,
      });

      return res.status(200).json(result);
    } catch (error) {
      return this.handleError(error, req, res);
    }
  }

  /**
   * GET /api/ai/usage/school
   * Acessível por SCHOOL e ADMIN: retorna consumo do mês atual vs. cota, breakdown por agente, latência média e taxa de erro.
   */
  async getSchoolUsage(req: Request, res: Response): Promise<Response> {
    try {
      const authenticatedUserId = req.user?.id;
      if (!authenticatedUserId) {
        throw new AppError("Não autenticado.", 401);
      }

      const userRecord = await prisma.user.findUnique({
        where: { id: authenticatedUserId },
        select: { id: true, role: true, schoolId: true },
      });

      if (!userRecord) {
        throw new AppError("Usuário não encontrado.", 401);
      }

      const requestedSchoolId = (req.query?.schoolId as string | undefined)?.trim();

      // Isolamento multi-tenant estrito: usuários SCHOOL só podem ver a própria escola
      if (userRecord.role === Role.SCHOOL) {
        if (!userRecord.schoolId) {
          throw new AppError("Usuário gestor não possui escola vinculada.", 400);
        }
        if (requestedSchoolId && requestedSchoolId !== userRecord.schoolId) {
          throw new AppError(
            "Você não tem permissão para visualizar o consumo de IA de outra escola.",
            403
          );
        }
        const report = await aiQuotaService.getSchoolMonthlyUsage(userRecord.schoolId);
        return res.status(200).json(report);
      }

      // ADMIN pode inspecionar qualquer escola informada por ?schoolId= ou a primeira cadastrada
      let adminTargetSchoolId = requestedSchoolId || userRecord.schoolId || "";
      if (!adminTargetSchoolId) {
        const firstSchool = await prisma.school.findFirst({
          select: { id: true },
          orderBy: { createdAt: "asc" },
        });
        adminTargetSchoolId = firstSchool?.id || "";
      }

      const report = await aiQuotaService.getSchoolMonthlyUsage(adminTargetSchoolId);
      return res.status(200).json(report);
    } catch (error) {
      return this.handleError(error, req, res);
    }
  }

  /**
   * GET /api/ai/usage/admin
   * Acessível exclusivamente por ADMIN: ranking de consumo e custo estimado por escola para acompanhamento de margem B2B.
   */
  async getAdminUsage(req: Request, res: Response): Promise<Response> {
    try {
      const overview = await aiQuotaService.getAdminMonthlyUsageOverview();
      return res.status(200).json(overview);
    } catch (error) {
      return this.handleError(error, req, res);
    }
  }

  /**
   * PATCH /api/ai/usage/admin/schools/:schoolId/quota
   * Permite ao ADMIN alternar o plano (ESSENTIAL | PRO) ou customizar as cotas mensais da escola.
   */
  async updateSchoolQuota(req: Request, res: Response): Promise<Response> {
    try {
      const schoolId = String(req.params.schoolId || "").trim();
      if (!schoolId) {
        throw new AppError("O identificador da escola (schoolId) é obrigatório.", 400);
      }
      const parsed = UpdateSchoolAiQuotaSchema.parse(req.body || {});
      const updated = await aiQuotaService.updateSchoolQuota(schoolId, parsed);
      return res.status(200).json(updated);
    } catch (error) {
      return this.handleError(error, req, res);
    }
  }

  /**
   * GET /api/ai/observability
   * Dashboard P50/P95/P99, cache hits/misses, custos por agente e alertas operacionais.
   * Isolamento estrito: SCHOOL visualiza apenas sua própria escola; ADMIN visualiza global ou por ?schoolId=.
   */
  async getObservability(req: Request, res: Response): Promise<Response> {
    try {
      const authenticatedUserId = req.user?.id;
      if (!authenticatedUserId) {
        throw new AppError("Não autenticado.", 401);
      }

      const userRecord = await prisma.user.findUnique({
        where: { id: authenticatedUserId },
        select: { id: true, role: true, schoolId: true },
      });

      if (!userRecord) {
        throw new AppError("Usuário não encontrado.", 401);
      }

      const windowDays = Number(req.query.windowDays) || 30;
      const requestedSchoolId =
        typeof req.query.schoolId === "string" && req.query.schoolId.trim()
          ? req.query.schoolId.trim()
          : null;

      if (userRecord.role === Role.SCHOOL) {
        if (!userRecord.schoolId) {
          throw new AppError("Gestor escolar sem escola vinculada.", 403);
        }
        if (requestedSchoolId && requestedSchoolId !== userRecord.schoolId) {
          throw new AppError(
            "Você não tem permissão para consultar observabilidade de outra escola.",
            403
          );
        }
        const dashboard = await getAiObservabilityDashboard({
          schoolId: userRecord.schoolId,
          windowDays,
        });
        return res.status(200).json(dashboard);
      }

      const dashboard = await getAiObservabilityDashboard({
        schoolId: requestedSchoolId,
        windowDays,
      });
      return res.status(200).json(dashboard);
    } catch (error) {
      return this.handleError(error, req, res);
    }
  }
}

export const aiController = new AiController();
