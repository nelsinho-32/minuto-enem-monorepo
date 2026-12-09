import { QuestionReviewStatus, Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { AppError } from "../errors/AppError";
import { realtimeNotificationService } from "./realtime-notification.service";

export const CreateCustomQuestionSchema = z.object({
  year: z.coerce.number().int().min(2009).max(2035).default(2026),
  area: z.string().trim().min(2),
  subject: z.string().trim().min(2),
  topic: z.string().trim().optional(),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).default("MEDIUM"),
  text: z.string().trim().min(10, "O enunciado deve ter pelo menos 10 caracteres."),
  options: z
    .array(z.string().trim().min(1))
    .length(5, "A questão autoral deve possuir exatamente 5 alternativas (A–E)."),
  correctAnswer: z.coerce.number().int().min(0).max(4),
  explanation: z.string().trim().optional(),
  isAiGenerated: z.boolean().optional(),
  sourceReference: z.string().trim().max(300).optional(),
  initialStatus: z.enum(["DRAFT", "PENDING_REVIEW", "APPROVED"]).optional(),
});

const ReviewQuestionSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED", "RETIRED", "PENDING_REVIEW"]),
  reviewNotes: z.string().trim().max(1000).optional(),
});

const ContentReviewSettingsSchema = z.object({
  requireReviewForAi: z.boolean().default(true),
  requireReviewForTeacherBank: z.boolean().default(false),
  reviewerIds: z.array(z.string().min(1)).default([]),
});

export const CreateTaskTemplateSchema = z.object({
  title: z.string().trim().min(3),
  topic: z.string().trim().min(2),
  description: z.string().trim().optional(),
  creationMode: z.enum(["CUSTOM", "AUTO", "ESSAY"]).default("CUSTOM"),
  questionIds: z.array(z.string().min(1)).default([]),
});

export class TeacherBankService {
  async createCustomQuestion(
    authorId: string,
    schoolId: string | null | undefined,
    rawInput: unknown
  ) {
    const parsed = CreateCustomQuestionSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new AppError(
        parsed.error.issues[0]?.message || "Dados inválidos para questão autoral.",
        400
      );
    }

    const d = parsed.data;
    const errorRate =
      d.difficulty === "EASY" ? 30 : d.difficulty === "HARD" ? 75 : 50;
    const isAiGenerated = Boolean(d.isAiGenerated);

    let requireReview = isAiGenerated;
    if (schoolId) {
      const school = await prisma.school.findUnique({
        where: { id: schoolId },
        select: { contentReviewSettings: true },
      });
      const settings = (school?.contentReviewSettings as Record<string, unknown> | null) || {};
      if (isAiGenerated && settings.requireReviewForAi !== false) {
        requireReview = true;
      }
      if (!isAiGenerated && settings.requireReviewForTeacherBank === true) {
        requireReview = true;
      }
    }

    // Conteúdo gerado por IA ou sujeito à revisão escolar nunca é publicado automaticamente sem aprovação humana.
    const initialStatus: QuestionReviewStatus =
      d.initialStatus === "DRAFT"
        ? QuestionReviewStatus.DRAFT
        : requireReview || d.initialStatus === "PENDING_REVIEW"
          ? QuestionReviewStatus.PENDING_REVIEW
          : QuestionReviewStatus.APPROVED;

    const created = await prisma.question.create({
      data: {
        year: d.year,
        area: d.area,
        subject: d.subject,
        topic: d.topic || null,
        difficulty: d.difficulty,
        // Transparência psicométrica: questão autoral NÃO é calibrada pela TRI (sem paramA/B/C
        // nem nationalAccuracyPct); guarda apenas estimativa pedagógica.
        estimatedDifficulty: d.difficulty,
        applicationType: "INEDITO",
        calibrationStatus: "PEDAGOGICAL_ESTIMATE",
        calibratedAt: null,
        sourceReference:
          d.sourceReference ||
          (isAiGenerated
            ? "Gerada com apoio de IA (sujeita à revisão pedagógica humana)"
            : "Autoral — professor da escola (estimativa pedagógica, não calibrada pelo INEP)"),
        reviewStatus: initialStatus,
        reviewedById: initialStatus === QuestionReviewStatus.APPROVED ? authorId : null,
        reviewedAt: initialStatus === QuestionReviewStatus.APPROVED ? new Date() : null,
        errorRate,
        text: d.text,
        options: d.options,
        correctAnswer: d.correctAnswer,
        explanation:
          d.explanation || "Questão autoral criada pelo docente da turma.",
        isCustom: true,
        isAiGenerated,
        authorId,
        schoolId: schoolId || null,
      },
    });

    await prisma.questionRevisionLog.create({
      data: {
        questionId: created.id,
        actorId: authorId,
        previousStatus: null,
        newStatus: initialStatus,
        changeSummary: isAiGenerated
          ? "Questão gerada com apoio de IA criada aguardando revisão humana."
          : `Questão autoral criada com status ${initialStatus}.`,
        snapshot: {
          text: created.text,
          isAiGenerated,
          calibrationStatus: created.calibrationStatus,
        },
      },
    });

    return created;
  }

  async reviewQuestion(
    questionId: string,
    actor: { id: string; role: Role; schoolId?: string | null },
    rawInput: unknown
  ) {
    const parsed = ReviewQuestionSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || "Decisão de revisão inválida.", 400);
    }

    const question = await prisma.question.findUnique({ where: { id: questionId } });
    if (!question) {
      throw new AppError("Questão não encontrada.", 404);
    }

    if (
      actor.role !== Role.ADMIN &&
      question.schoolId &&
      actor.schoolId !== question.schoolId
    ) {
      throw new AppError("Sem permissão para revisar questão de outra instituição.", 403);
    }

    if (question.schoolId && actor.role === Role.TEACHER) {
      const school = await prisma.school.findUnique({
        where: { id: question.schoolId },
        select: { contentReviewSettings: true },
      });
      const settings = (school?.contentReviewSettings as Record<string, unknown> | null) || {};
      const reviewerIds = Array.isArray(settings.reviewerIds)
        ? settings.reviewerIds.map(String)
        : [];
      if (
        reviewerIds.length > 0 &&
        !reviewerIds.includes(actor.id) &&
        parsed.data.decision === "APPROVED"
      ) {
        throw new AppError(
          "Apenas revisores designados pela escola podem aprovar esta questão.",
          403
        );
      }
    }

    const newStatus = parsed.data.decision as QuestionReviewStatus;
    const updated = await prisma.question.update({
      where: { id: question.id },
      data: {
        reviewStatus: newStatus,
        reviewedById: actor.id,
        reviewedAt: new Date(),
        reviewNotes: parsed.data.reviewNotes || null,
      },
    });

    await prisma.questionRevisionLog.create({
      data: {
        questionId: question.id,
        actorId: actor.id,
        previousStatus: question.reviewStatus,
        newStatus,
        changeSummary:
          parsed.data.reviewNotes ||
          `Status alterado de ${question.reviewStatus} para ${newStatus}.`,
        snapshot: {
          text: updated.text,
          reviewNotes: updated.reviewNotes,
        },
      },
    });

    if (question.schoolId) {
      await prisma.auditLog.create({
        data: {
          schoolId: question.schoolId,
          actorId: actor.id,
          actorName: actor.role,
          action: "QUESTION_REVIEW_UPDATED",
          targetType: "Question",
          targetId: question.id,
          details: {
            previousStatus: question.reviewStatus,
            newStatus,
            isAiGenerated: question.isAiGenerated,
            result: "SUCCESS",
          },
        },
      });
    }

    return updated;
  }

  async getQuestionHistory(questionId: string, actor: { role: Role; schoolId?: string | null }) {
    const question = await prisma.question.findUnique({
      where: { id: questionId },
      select: { id: true, schoolId: true, reviewStatus: true, isAiGenerated: true },
    });
    if (!question) {
      throw new AppError("Questão não encontrada.", 404);
    }
    if (actor.role !== Role.ADMIN && question.schoolId && actor.schoolId !== question.schoolId) {
      throw new AppError("Sem permissão para acessar histórico de outra instituição.", 403);
    }

    const revisions = await prisma.questionRevisionLog.findMany({
      where: { questionId },
      orderBy: { createdAt: "desc" },
    });
    return { question, revisions };
  }

  async updateContentReviewSettings(schoolId: string, actorId: string, rawInput: unknown) {
    const parsed = ContentReviewSettingsSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || "Configuração inválida.", 400);
    }

    const updated = await prisma.school.update({
      where: { id: schoolId },
      data: { contentReviewSettings: parsed.data },
      select: { id: true, contentReviewSettings: true },
    });

    await prisma.auditLog.create({
      data: {
        schoolId,
        actorId,
        actorName: "SCHOOL",
        action: "SCHOOL_CONTENT_REVIEW_SETTINGS_UPDATED",
        targetType: "School",
        targetId: schoolId,
        details: { ...parsed.data, result: "SUCCESS" },
      },
    });

    return updated;
  }

  async listCustomQuestions(
    userId: string,
    role: string,
    schoolId?: string | null
  ) {
    const where: any = { isCustom: true };
    if (role === "TEACHER") {
      where.OR = [
        { authorId: userId },
        ...(schoolId ? [{ schoolId }] : []),
      ];
    } else if (role === "SCHOOL" && schoolId) {
      where.schoolId = schoolId;
    }

    return prisma.question.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 150,
    });
  }

  async deleteCustomQuestion(questionId: string, userId: string, role: string) {
    const existing = await prisma.question.findUnique({
      where: { id: questionId },
      select: { id: true, isCustom: true, authorId: true },
    });

    if (!existing || !existing.isCustom) {
      throw new AppError("Questão autoral não encontrada.", 404);
    }

    if (
      role !== "ADMIN" &&
      role !== "SCHOOL" &&
      existing.authorId !== userId
    ) {
      throw new AppError("Sem permissão para excluir esta questão.", 403);
    }

    await prisma.question.delete({ where: { id: questionId } });
    return { deleted: true };
  }

  async createTaskTemplate(
    teacherId: string,
    schoolId: string | null | undefined,
    rawInput: unknown
  ) {
    const parsed = CreateTaskTemplateSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new AppError(
        parsed.error.issues[0]?.message || "Dados inválidos para modelo de lista.",
        400
      );
    }

    return prisma.taskTemplate.create({
      data: {
        ...parsed.data,
        description: parsed.data.description || null,
        teacherId,
        schoolId: schoolId || null,
      },
    });
  }

  async listTaskTemplates(
    userId: string,
    role: string,
    schoolId?: string | null
  ) {
    const where: any = {};
    if (role === "TEACHER") {
      where.OR = [
        { teacherId: userId },
        ...(schoolId ? [{ schoolId }] : []),
      ];
    } else if (role === "SCHOOL" && schoolId) {
      where.schoolId = schoolId;
    }

    return prisma.taskTemplate.findMany({
      where,
      include: {
        teacher: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async applyTemplateToClassrooms(
    templateId: string,
    userId: string,
    classroomIds: string[],
    dueDate?: string
  ) {
    if (!Array.isArray(classroomIds) || classroomIds.length === 0) {
      throw new AppError("Selecione ao menos uma turma para aplicar o modelo.", 400);
    }

    const template = await prisma.taskTemplate.findUnique({
      where: { id: templateId },
    });
    if (!template) {
      throw new AppError("Modelo de lista não encontrado.", 404);
    }

    const parsedDueDate = dueDate ? new Date(dueDate) : null;
    const createdTasks = [];

    for (const classroomId of classroomIds) {
      const room = await prisma.classroom.findUnique({
        where: { id: classroomId },
        select: { id: true, code: true, name: true },
      });
      if (!room) continue;

      const task = await prisma.task.create({
        data: {
          title: template.title,
          topic: template.topic,
          description: template.description,
          creationMode: template.creationMode,
          questionIds: template.questionIds,
          classId: room.code,
          classroomId: room.id,
          dueDate: parsedDueDate,
          status: "PENDING",
        },
      });
      createdTasks.push(task);

      void realtimeNotificationService.notifyClassroomStudents(
        room.id,
        {
          type: "NEW_TASK",
          title: `Nova lista em ${room.name}`,
          body: `"${template.title}" já está disponível para resolução.`,
          route: `/classes/${room.id}`,
        },
        userId
      );
    }

    return { appliedCount: createdTasks.length, tasks: createdTasks };
  }
}

export const teacherBankService = new TeacherBankService();
