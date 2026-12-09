import { Role } from "@prisma/client";
import { hasCapability, type Capability } from "@minuto-enem/shared";
import { prisma } from "../lib/prisma";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "../errors/AppError";

export interface PolicyActor {
  id: string;
  role: Role | string;
  schoolId?: string | null;
}

export function assertActorCapability(
  actor: PolicyActor | undefined,
  capability: Capability
): void {
  if (!actor?.id) {
    throw new UnauthorizedError("Usuário não autenticado.");
  }
  if (!hasCapability(actor.role, capability)) {
    throw new ForbiddenError(
      `Acesso negado. Capacidade obrigatória: ${capability}.`,
      { capability, role: actor.role }
    );
  }
}

export async function assertTeacherOwnsClassroom(
  actor: PolicyActor,
  classroomId: string
) {
  const classroom = await prisma.classroom.findUnique({
    where: { id: classroomId },
    select: { id: true, teacherId: true, schoolId: true, name: true },
  });

  if (!classroom) {
    throw new NotFoundError("Turma não encontrada.");
  }

  if (actor.role === Role.ADMIN) {
    return classroom;
  }

  if (actor.role === Role.SCHOOL) {
    if (!actor.schoolId || classroom.schoolId !== actor.schoolId) {
      throw new ForbiddenError("Esta turma pertence a outra instituição de ensino.");
    }
    return classroom;
  }

  if (actor.role === Role.TEACHER) {
    if (classroom.teacherId !== actor.id) {
      throw new ForbiddenError(
        "Você não é o professor responsável por esta turma."
      );
    }
    return classroom;
  }

  throw new ForbiddenError("Acesso negado para gerenciar esta turma.");
}

export async function assertStudentEnrolledInClassroom(
  studentId: string,
  classroomId: string
) {
  const classroom = await prisma.classroom.findUnique({
    where: { id: classroomId },
    select: {
      id: true,
      schoolId: true,
      students: {
        where: { id: studentId },
        select: { id: true },
      },
    },
  });

  if (!classroom) {
    throw new NotFoundError("Turma não encontrada.");
  }

  if (classroom.students.length === 0) {
    throw new ForbiddenError(
      "Você não está matriculado na turma solicitada."
    );
  }

  return classroom;
}

export function assertSchoolScope(
  actor: PolicyActor,
  targetSchoolId: string | null | undefined
): void {
  if (actor.role === Role.ADMIN) {
    return;
  }
  if (!actor.schoolId || !targetSchoolId || actor.schoolId !== targetSchoolId) {
    throw new ForbiddenError(
      "Acesso negado. Recurso pertence a outra instituição de ensino."
    );
  }
}
