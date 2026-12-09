import { InterventionStatus, Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { AppError } from "../errors/AppError";

export interface InterventionActor {
  id: string;
  role: Role;
  schoolId?: string | null;
}

const CreateInterventionSchema = z.object({
  studentId: z.string().min(1),
  classroomId: z.string().optional(),
  signalType: z.enum(["INACTIVITY", "ACCURACY_DROP", "STREAK_BREAK", "TEACHER_CONCERN"]),
  signalSummary: z.string().trim().min(5).max(1000),
  suggestedAction: z.string().trim().max(500).optional(),
  assignedToId: z.string().optional(),
  dueDate: z.string().optional(),
});

const UpdateInterventionSchema = z.object({
  assignedToId: z.string().nullable().optional(),
  suggestedAction: z.string().trim().max(500).optional(),
  dueDate: z.string().nullable().optional(),
  status: z.enum(["OPEN", "IN_PROGRESS", "CONTACTED", "RESOLVED", "DISMISSED"]).optional(),
  educatorDecision: z.string().trim().max(500).optional(),
  outcomeSummary: z.string().trim().max(1000).optional(),
});

const AddInterventionNoteSchema = z.object({
  entryType: z.enum(["CONTACT", "REINFORCEMENT", "OUTCOME", "STATUS_CHANGE"]).default("CONTACT"),
  content: z.string().trim().min(3).max(1500),
  recommendedTaskId: z.string().optional(),
});

export class InterventionService {
  private async assertCaseAccess(actor: InterventionActor, caseId: string) {
    const item = await prisma.interventionCase.findUnique({
      where: { id: caseId },
      include: {
        notes: { orderBy: { createdAt: "asc" } },
      },
    });
    if (!item) {
      throw new AppError("Caso de acompanhamento não encontrado.", 404);
    }

    if (actor.role === Role.ADMIN) return item;

    if (!actor.schoolId || item.schoolId !== actor.schoolId) {
      throw new AppError("Acesso negado ao caso de acompanhamento de outra instituição.", 403);
    }

    if (actor.role === Role.SCHOOL) return item;

    if (actor.role === Role.TEACHER) {
      const teachesStudent = await prisma.classroom.findFirst({
        where: {
          teacherId: actor.id,
          schoolId: actor.schoolId,
          students: { some: { id: item.studentId } },
        },
        select: { id: true },
      });
      if (!teachesStudent && item.assignedToId !== actor.id) {
        throw new AppError("Professor só pode acessar casos de alunos das próprias turmas.", 403);
      }
      return item;
    }

    throw new AppError("Sem permissão para acessar casos de intervenção.", 403);
  }

  async createCase(actor: InterventionActor, rawInput: unknown) {
    const parsed = CreateInterventionSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || "Dados inválidos.", 400);
    }
    const d = parsed.data;

    const student = await prisma.user.findUnique({
      where: { id: d.studentId },
      select: { id: true, name: true, role: true, schoolId: true },
    });
    if (!student || student.role !== Role.STUDENT) {
      throw new AppError("Estudante não encontrado.", 404);
    }

    const effectiveSchoolId = actor.schoolId || student.schoolId;
    if (!effectiveSchoolId || (actor.role !== Role.ADMIN && student.schoolId !== effectiveSchoolId)) {
      throw new AppError("Estudante não pertence à sua instituição.", 403);
    }

    if (actor.role === Role.TEACHER) {
      const teachesStudent = await prisma.classroom.findFirst({
        where: {
          teacherId: actor.id,
          schoolId: effectiveSchoolId,
          students: { some: { id: d.studentId } },
        },
        select: { id: true },
      });
      if (!teachesStudent) {
        throw new AppError("Professor só pode abrir acompanhamento para alunos das próprias turmas.", 403);
      }
    }

    const created = await prisma.interventionCase.create({
      data: {
        schoolId: effectiveSchoolId,
        classroomId: d.classroomId || null,
        studentId: d.studentId,
        assignedToId: d.assignedToId || actor.id,
        createdById: actor.id,
        signalType: d.signalType,
        signalSummary: d.signalSummary,
        signalSource: "AUTOMATIC_SIGNAL",
        // Nunca rotula automaticamente o estudante como evadido; decisão pertence ao educador.
        educatorDecision: null,
        suggestedAction: d.suggestedAction || null,
        dueDate: d.dueDate ? new Date(d.dueDate) : null,
        status: InterventionStatus.OPEN,
      },
      include: { notes: true },
    });

    await prisma.auditLog.create({
      data: {
        schoolId: effectiveSchoolId,
        actorId: actor.id,
        actorName: actor.role,
        action: "INTERVENTION_CASE_CREATED",
        targetType: "InterventionCase",
        targetId: created.id,
        details: {
          studentId: d.studentId,
          signalType: d.signalType,
          signalSource: "AUTOMATIC_SIGNAL",
          result: "SUCCESS",
        },
      },
    });

    return created;
  }

  async listCases(actor: InterventionActor, statusFilter?: string) {
    const validStatus =
      statusFilter && ["OPEN", "IN_PROGRESS", "CONTACTED", "RESOLVED", "DISMISSED"].includes(statusFilter)
        ? (statusFilter as InterventionStatus)
        : undefined;

    if (actor.role === Role.ADMIN) {
      return prisma.interventionCase.findMany({
        where: validStatus ? { status: validStatus } : undefined,
        include: { notes: { orderBy: { createdAt: "desc" } } },
        orderBy: { createdAt: "desc" },
      });
    }

    if (!actor.schoolId) {
      throw new AppError("Instituição não identificada.", 400);
    }

    if (actor.role === Role.SCHOOL) {
      return prisma.interventionCase.findMany({
        where: {
          schoolId: actor.schoolId,
          ...(validStatus ? { status: validStatus } : {}),
        },
        include: { notes: { orderBy: { createdAt: "desc" } } },
        orderBy: { createdAt: "desc" },
      });
    }

    if (actor.role === Role.TEACHER) {
      const classrooms = await prisma.classroom.findMany({
        where: { teacherId: actor.id, schoolId: actor.schoolId },
        select: { students: { select: { id: true } } },
      });
      const studentIds = Array.from(
        new Set(classrooms.flatMap((c) => c.students.map((s) => s.id)))
      );

      return prisma.interventionCase.findMany({
        where: {
          schoolId: actor.schoolId,
          ...(validStatus ? { status: validStatus } : {}),
          OR: [{ studentId: { in: studentIds } }, { assignedToId: actor.id }],
        },
        include: { notes: { orderBy: { createdAt: "desc" } } },
        orderBy: { createdAt: "desc" },
      });
    }

    throw new AppError("Sem permissão para listar casos de intervenção.", 403);
  }

  async updateCase(actor: InterventionActor, caseId: string, rawInput: unknown) {
    const existing = await this.assertCaseAccess(actor, caseId);
    const parsed = UpdateInterventionSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || "Dados inválidos.", 400);
    }
    const d = parsed.data;
    const nextStatus = d.status ? (d.status as InterventionStatus) : existing.status;

    const updated = await prisma.interventionCase.update({
      where: { id: existing.id },
      data: {
        ...(d.assignedToId !== undefined ? { assignedToId: d.assignedToId } : {}),
        ...(d.suggestedAction !== undefined ? { suggestedAction: d.suggestedAction } : {}),
        ...(d.dueDate !== undefined ? { dueDate: d.dueDate ? new Date(d.dueDate) : null } : {}),
        ...(d.status !== undefined ? { status: nextStatus } : {}),
        ...(d.educatorDecision !== undefined ? { educatorDecision: d.educatorDecision } : {}),
        ...(d.outcomeSummary !== undefined ? { outcomeSummary: d.outcomeSummary } : {}),
        ...(nextStatus === InterventionStatus.RESOLVED || nextStatus === InterventionStatus.DISMISSED
          ? { resolvedAt: new Date() }
          : {}),
      },
      include: { notes: { orderBy: { createdAt: "asc" } } },
    });

    await prisma.auditLog.create({
      data: {
        schoolId: existing.schoolId,
        actorId: actor.id,
        actorName: actor.role,
        action: "INTERVENTION_CASE_UPDATED",
        targetType: "InterventionCase",
        targetId: existing.id,
        details: {
          previousStatus: existing.status,
          newStatus: updated.status,
          educatorDecision: updated.educatorDecision,
          result: "SUCCESS",
        },
      },
    });

    return updated;
  }

  async addNote(actor: InterventionActor, caseId: string, rawInput: unknown) {
    const existing = await this.assertCaseAccess(actor, caseId);
    const parsed = AddInterventionNoteSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || "Nota inválida.", 400);
    }
    const d = parsed.data;

    const note = await prisma.interventionNote.create({
      data: {
        caseId: existing.id,
        authorId: actor.id,
        entryType: d.entryType,
        content: d.content,
        recommendedTaskId: d.recommendedTaskId || null,
      },
    });

    if (d.entryType === "CONTACT" && existing.status === InterventionStatus.OPEN) {
      await prisma.interventionCase.update({
        where: { id: existing.id },
        data: { status: InterventionStatus.CONTACTED },
      });
    }

    return note;
  }
}

export const interventionService = new InterventionService();
