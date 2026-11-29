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

export class AiController {
  private handleError(error: unknown, res: Response): Response {
    if (error instanceof AppError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    if (error instanceof ZodError) {
      const issues = error.issues.map((i) => i.message).join(", ");
      return res.status(400).json({ error: `Dados inválidos: ${issues}` });
    }
    const message =
      error instanceof Error
        ? error.message
        : "Erro interno ao processar requisição de IA.";
    return res.status(500).json({ error: message });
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
      return this.handleError(error, res);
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
      return this.handleError(error, res);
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
        userRecord.schoolId || (req.body?.schoolId as string | undefined) || "";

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
      return this.handleError(error, res);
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
      return this.handleError(error, res);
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
      return this.handleError(error, res);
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
      return this.handleError(error, res);
    }
  }
}

export const aiController = new AiController();
