import { Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { AppError } from "../errors/AppError";

const CreateGuardianLinkSchema = z.object({
  guardianId: z.string().min(1),
  studentId: z.string().min(1),
  relationship: z.string().trim().min(2).max(60).default("RESPONSAVEL"),
});

const RevokeGuardianLinkSchema = z.object({
  reason: z.string().trim().min(3).max(400),
});

export class GuardianService {
  async createLink(
    actor: { id: string; role: Role; schoolId?: string | null },
    rawInput: unknown
  ) {
    const parsed = CreateGuardianLinkSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || "Dados de vínculo inválidos.", 400);
    }
    const d = parsed.data;

    const [guardian, student] = await Promise.all([
      prisma.user.findUnique({
        where: { id: d.guardianId },
        select: { id: true, role: true, isActive: true },
      }),
      prisma.user.findUnique({
        where: { id: d.studentId },
        select: { id: true, role: true, schoolId: true, name: true },
      }),
    ]);

    if (!guardian || guardian.role !== Role.GUARDIAN || !guardian.isActive) {
      throw new AppError("Usuário responsável (GUARDIAN) inválido ou inativo.", 400);
    }
    if (!student || student.role !== Role.STUDENT) {
      throw new AppError("Estudante não encontrado.", 404);
    }
    if (actor.role !== Role.ADMIN && (!actor.schoolId || student.schoolId !== actor.schoolId)) {
      throw new AppError("Gestor só pode vincular responsáveis a estudantes da própria escola.", 403);
    }

    const link = await prisma.guardianLink.upsert({
      where: {
        guardianId_studentId: {
          guardianId: d.guardianId,
          studentId: d.studentId,
        },
      },
      create: {
        guardianId: d.guardianId,
        studentId: d.studentId,
        schoolId: student.schoolId,
        relationship: d.relationship,
        status: "ACTIVE",
        allowEssays: false,
        allowMessages: false,
        grantedById: actor.id,
      },
      update: {
        status: "ACTIVE",
        relationship: d.relationship,
        allowEssays: false,
        allowMessages: false,
        revokedById: null,
        revokedAt: null,
        revocationReason: null,
        grantedById: actor.id,
      },
    });

    await prisma.auditLog.create({
      data: {
        schoolId: student.schoolId,
        actorId: actor.id,
        actorName: actor.role,
        action: "GUARDIAN_LINK_CREATED",
        targetType: "GuardianLink",
        targetId: link.id,
        details: {
          guardianId: d.guardianId,
          studentId: d.studentId,
          relationship: d.relationship,
          allowEssays: false,
          allowMessages: false,
          result: "SUCCESS",
        },
      },
    });

    return link;
  }

  async revokeLink(
    actor: { id: string; role: Role; schoolId?: string | null },
    linkId: string,
    rawInput: unknown
  ) {
    const parsed = RevokeGuardianLinkSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || "Informe o motivo da revogação.", 400);
    }

    const existing = await prisma.guardianLink.findUnique({ where: { id: linkId } });
    if (!existing) {
      throw new AppError("Vínculo de responsável não encontrado.", 404);
    }
    if (actor.role !== Role.ADMIN && (!actor.schoolId || existing.schoolId !== actor.schoolId)) {
      throw new AppError("Sem permissão para revogar vínculo de outra instituição.", 403);
    }

    const revoked = await prisma.guardianLink.update({
      where: { id: linkId },
      data: {
        status: "REVOKED",
        revokedById: actor.id,
        revokedAt: new Date(),
        revocationReason: parsed.data.reason,
      },
    });

    await prisma.auditLog.create({
      data: {
        schoolId: existing.schoolId,
        actorId: actor.id,
        actorName: actor.role,
        action: "GUARDIAN_LINK_REVOKED",
        targetType: "GuardianLink",
        targetId: linkId,
        details: {
          guardianId: existing.guardianId,
          studentId: existing.studentId,
          reason: parsed.data.reason,
          result: "SUCCESS",
        },
      },
    });

    return revoked;
  }

  /**
   * Retorna apenas indicadores autorizados do estudante vinculado ao responsável.
   * Por padrão nunca expõe redações, mensagens de chat ou anotações pessoais.
   */
  async getAuthorizedStudentSummary(guardianId: string, studentId: string) {
    const link = await prisma.guardianLink.findUnique({
      where: {
        guardianId_studentId: { guardianId, studentId },
      },
    });

    if (!link || link.status !== "ACTIVE") {
      throw new AppError("Vínculo de responsável inexistente ou revogado.", 403);
    }

    const [student, submissions, classrooms] = await Promise.all([
      prisma.user.findUnique({
        where: { id: studentId },
        select: {
          id: true,
          name: true,
          currentStreak: true,
          longestStreak: true,
          lastStudyDate: true,
          xp: true,
        },
      }),
      prisma.taskSubmission.findMany({
        where: { studentId },
        select: { score: true, status: true, updatedAt: true },
      }),
      prisma.classroom.findMany({
        where: { students: { some: { id: studentId } } },
        select: { id: true, name: true },
      }),
    ]);

    if (!student) {
      throw new AppError("Estudante não encontrado.", 404);
    }

    const completedSubmissions = submissions.filter((s) => s.score !== null);
    const averageScore =
      completedSubmissions.length > 0
        ? Number(
            (
              completedSubmissions.reduce((acc, s) => acc + Number(s.score || 0), 0) /
              completedSubmissions.length
            ).toFixed(2)
          )
        : null;

    return {
      student: {
        id: student.id,
        name: student.name,
        currentStreak: student.currentStreak,
        longestStreak: student.longestStreak,
        lastStudyDate: student.lastStudyDate,
        xp: student.xp,
      },
      classrooms,
      academicSummary: {
        totalSubmissions: submissions.length,
        averageScore,
      },
      privacyBoundaries: {
        essaysExposed: false,
        messagesExposed: false,
      },
    };
  }
}

export const guardianService = new GuardianService();
