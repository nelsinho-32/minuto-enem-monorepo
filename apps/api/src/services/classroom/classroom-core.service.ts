import crypto from "crypto";
import type { Classroom } from "@prisma/client";
import type { CreateClassroomInput } from "@minuto-enem/shared";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../errors/AppError";

export interface UpdateClassroomData {
  name?: string;
  code?: string;
}

function isPrismaUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "P2002"
  );
}

export class ClassroomCoreService {
  /**
   * Lista as salas de aula.
   * Se informado o `userId`, lista salas onde o usuário é professor ou aluno.
   */
  async listClassrooms(userId?: string, role?: string) {
    if (!userId) {
      return [];
    }

    let userRole = role?.toUpperCase();
    if (!userRole) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { role: true },
      });
      userRole = user?.role;
    }

    if (userRole === "TEACHER") {
      return prisma.classroom.findMany({
        where: { teacherId: userId },
        include: {
          teacher: { select: { id: true, name: true, email: true } },
          _count: { select: { students: true, tasks: true } },
        },
        orderBy: { createdAt: "desc" },
      });
    }

    // Para estudantes (STUDENT), retorna APENAS as salas onde o aluno foi
    // explicitamente matriculado através do código de convite da turma
    return prisma.classroom.findMany({
      where: {
        students: { some: { id: userId } },
      },
      include: {
        teacher: { select: { id: true, name: true, email: true } },
        _count: { select: { students: true, tasks: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  /**
   * Busca detalhes completos de uma sala por ID ou Código.
   */
  async getClassroomById(identifier: string, userId?: string) {
    if (!identifier?.trim()) {
      throw new AppError("Identificador da sala é obrigatório.", 400);
    }

    const cleanIdentifier = identifier.trim();

    const classroom = await prisma.classroom.findFirst({
      where: {
        OR: [
          { id: cleanIdentifier },
          {
            code: {
              equals: cleanIdentifier.toUpperCase(),
              mode: "insensitive",
            },
          },
        ],
      },
      include: {
        teacher: {
          select: { id: true, name: true, email: true },
        },
        students: {
          select: {
            id: true,
            name: true,
            email: true,
            xp: true,
            currentStreak: true,
            lastStudyDate: true,
          },
          orderBy: { xp: "desc" },
        },
        tasks: {
          orderBy: { createdAt: "desc" },
        },
        lessons: {
          orderBy: { createdAt: "desc" },
          include: {
            subject: {
              select: { id: true, name: true, slug: true, icon: true },
            },
            topic: {
              select: { id: true, name: true, slug: true },
            },
          },
        },
        _count: {
          select: { students: true, tasks: true, lessons: true },
        },
      },
    });

    if (!classroom) {
      throw new AppError("Sala de aula não encontrada.", 404);
    }

    // Se o usuário solicitante estiver autenticado, garante que apenas o professor
    // proprietário ou alunos matriculados na sala tenham acesso aos detalhes internos
    if (userId) {
      const isTeacher = classroom.teacherId === userId;
      const isStudent = classroom.students.some((s) => s.id === userId);

      if (!isTeacher && !isStudent) {
        throw new AppError(
          "Você não tem permissão para acessar esta turma. Entre na turma informando o código de convite.",
          403
        );
      }
    }

    return classroom;
  }

  /**
   * Cria uma nova sala (Classroom) vinculada ao professor criador (1:N).
   * Impede estritamente a criação de turmas com o mesmo código para evitar conflitos.
   */
  async createClassroom({ name, teacherId, code }: CreateClassroomInput) {
    if (!name || !name.trim()) {
      throw new AppError("O nome da sala é obrigatório.", 400);
    }

    if (!teacherId) {
      throw new AppError("O identificador do professor é obrigatório.", 400);
    }

    let roomCode = code?.trim().toUpperCase() || "";

    if (!roomCode) {
      let uniqueFound = false;
      let attempts = 0;
      while (!uniqueFound && attempts < 20) {
        attempts++;
        roomCode = crypto.randomBytes(3).toString("hex").toUpperCase();
        const existing = await prisma.classroom.findFirst({
          where: {
            code: {
              equals: roomCode,
              mode: "insensitive",
            },
          },
        });
        if (!existing) {
          uniqueFound = true;
        }
      }
      if (!uniqueFound) {
        roomCode = `TUR-${Date.now().toString(36).slice(-4).toUpperCase()}`;
      }
    } else {
      if (roomCode.length < 3) {
        throw new AppError("O código da turma deve ter pelo menos 3 caracteres.", 400);
      }
      if (!/^[A-Z0-9_-]+$/.test(roomCode)) {
        throw new AppError("O código da turma deve conter apenas letras, números e hífens.", 400);
      }

      const existingCode = await prisma.classroom.findFirst({
        where: {
          code: {
            equals: roomCode,
            mode: "insensitive",
          },
        },
      });

      if (existingCode) {
        throw new AppError(
          `Já existe uma turma cadastrada com o código "${roomCode}". Escolha outro código para evitar conflitos.`,
          409
        );
      }
    }

    try {
      const classroom = await prisma.classroom.create({
        data: {
          name: name.trim(),
          code: roomCode,
          teacherId,
        },
        include: {
          teacher: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          _count: {
            select: { students: true, tasks: true },
          },
        },
      });

      return classroom;
    } catch (err: unknown) {
      if (isPrismaUniqueConstraintError(err)) {
        throw new AppError(
          `Já existe uma turma cadastrada com o código "${roomCode}". Escolha outro código para evitar conflitos.`,
          409
        );
      }
      throw err;
    }
  }

  /**
   * Atualiza os dados de uma sala de aula (apenas pelo professor proprietário).
   */
  async updateClassroom(
    id: string,
    data: UpdateClassroomData,
    teacherId?: string
  ) {
    const classroom = await prisma.classroom.findUnique({
      where: { id },
    });

    if (!classroom) {
      throw new AppError("Sala de aula não encontrada.", 404);
    }

    if (teacherId && classroom.teacherId !== teacherId) {
      throw new AppError(
        "Apenas o professor proprietário da sala pode editá-la.",
        403
      );
    }

    if (data.code) {
      const formattedCode = data.code.trim().toUpperCase();
      if (formattedCode.length < 3) {
        throw new AppError("O código da sala deve ter pelo menos 3 caracteres.", 400);
      }
      if (!/^[A-Z0-9_-]+$/.test(formattedCode)) {
        throw new AppError("O código da sala deve conter apenas letras, números e hífens.", 400);
      }

      const existing = await prisma.classroom.findFirst({
        where: {
          code: {
            equals: formattedCode,
            mode: "insensitive",
          },
        },
      });
      if (existing && existing.id !== id) {
        throw new AppError(
          `Já existe uma turma cadastrada com o código "${formattedCode}". Escolha outro código para evitar conflitos.`,
          409
        );
      }
      data.code = formattedCode;
    }

    return prisma.classroom.update({
      where: { id },
      data: {
        ...(data.name ? { name: data.name.trim() } : {}),
        ...(data.code ? { code: data.code } : {}),
      },
      include: {
        teacher: { select: { id: true, name: true, email: true } },
        _count: { select: { students: true, tasks: true } },
      },
    });
  }

  /**
   * Remove uma sala de aula (apenas pelo professor proprietário).
   */
  async deleteClassroom(id: string, teacherId?: string) {
    const classroom = await prisma.classroom.findUnique({
      where: { id },
    });

    if (!classroom) {
      throw new AppError("Sala de aula não encontrada.", 404);
    }

    if (teacherId && classroom.teacherId !== teacherId) {
      throw new AppError(
        "Apenas o professor proprietário da sala pode excluí-la.",
        403
      );
    }

    await prisma.classroom.delete({
      where: { id },
    });

    return { message: "Sala de aula excluída com sucesso." };
  }

  /**
   * Matricula um aluno na sala (relação N:N) através do código da sala.
   */
  async enrollStudent(code: string, studentId: string) {
    if (!code || !code.trim()) {
      throw new AppError("O código da sala é obrigatório.", 400);
    }

    const cleanCode = code.trim().toUpperCase();

    const classroom = await prisma.classroom.findFirst({
      where: {
        code: {
          equals: cleanCode,
          mode: "insensitive",
        },
      },
      include: { students: { select: { id: true } } },
    });

    if (!classroom) {
      throw new AppError("Sala de aula não encontrada para o código informado.", 404);
    }

    if (classroom.teacherId === studentId) {
      throw new AppError(
        "Você é o professor proprietário desta turma e já possui acesso completo.",
        400
      );
    }

    const isAlreadyEnrolled = classroom.students.some((s) => s.id === studentId);
    if (isAlreadyEnrolled) {
      return classroom;
    }

    return prisma.classroom.update({
      where: { id: classroom.id },
      data: {
        students: {
          connect: { id: studentId },
        },
      },
      include: {
        teacher: {
          select: { id: true, name: true, email: true },
        },
        students: {
          select: { id: true, name: true, email: true, xp: true, currentStreak: true },
        },
        _count: {
          select: { students: true, tasks: true },
        },
      },
    });
  }

  /**
   * Remove a matrícula de um aluno da sala.
   */
  async unenrollStudent(classroomId: string, studentId: string) {
    const classroom = await prisma.classroom.findUnique({
      where: { id: classroomId },
    });

    if (!classroom) {
      throw new AppError("Sala de aula não encontrada.", 404);
    }

    await prisma.classroom.update({
      where: { id: classroomId },
      data: {
        students: {
          disconnect: { id: studentId },
        },
      },
    });

    return { message: "Aluno desvinculado da sala com sucesso." };
  }

  /**
   * Retorna os alunos matriculados na sala.
   */
  async listStudents(
    classroomId: string,
    teacherId?: string,
    resolveClassroom?: (id: string) => Promise<Awaited<ReturnType<ClassroomCoreService["getClassroomById"]>>>
  ) {
    const classroom = resolveClassroom
      ? await resolveClassroom(classroomId)
      : await this.getClassroomById(classroomId);

    if (teacherId && classroom.teacherId !== teacherId) {
      throw new AppError(
        "Acesso negado. Apenas o professor responsável pode listar os alunos.",
        403
      );
    }

    return classroom.students;
  }

  /**
   * Valida se a turma existe e se o professor autenticado é o proprietário responsável.
   */
  async validateTeacherClassroomAccess(
    classroomId: string,
    teacherId: string
  ): Promise<Classroom> {
    if (!classroomId?.trim()) {
      throw new AppError("O ID da turma é obrigatório.", 400);
    }
    if (!teacherId?.trim()) {
      throw new AppError("O ID do professor autenticado é obrigatório.", 401);
    }

    const cleanClassroomId = classroomId.trim();
    const classroom = await prisma.classroom.findFirst({
      where: {
        OR: [
          { id: cleanClassroomId },
          {
            code: {
              equals: cleanClassroomId.toUpperCase(),
              mode: "insensitive",
            },
          },
        ],
      },
    });

    if (!classroom) {
      throw new AppError("Turma não encontrada.", 404);
    }

    if (classroom.teacherId !== teacherId) {
      throw new AppError(
        "Acesso negado. Apenas o professor proprietário da turma pode adicionar materiais e realizar uploads para ela.",
        403
      );
    }

    return classroom;
  }
}

export const classroomCoreService = new ClassroomCoreService();
