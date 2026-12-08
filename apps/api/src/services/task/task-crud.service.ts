import { Role, type Prisma } from "@prisma/client";
import type {
  CreateTaskInput,
  UpdateTaskInput,
  CustomTeacherQuestionInput,
} from "@minuto-enem/shared";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../errors/AppError";
import { questionService, slugifyText } from "../question.service";
import { realtimeNotificationService } from "../realtime-notification.service";
import {
  taskBankService,
  normalizeDifficulty,
  type TaskFilterQuestionsParams,
  type PersistedCustomQuestion,
} from "./task-bank.service";
import { taskEssayService } from "./task-essay.service";

export interface AuthenticatedTaskRequester {
  id: string;
  role?: Role;
  schoolId?: string | null;
}

export type TaskRequesterInput =
  | AuthenticatedTaskRequester
  | string
  | null
  | undefined;

export type CreateTaskPayload = CreateTaskInput & {
  subject?: string;
  difficulty?: string;
  year?: number | string;
  quantity?: number;
  count?: number;
  questions?: CustomTeacherQuestionInput[];
};

export type UpdateTaskPayload = UpdateTaskInput & {
  difficulty?: string;
};

export interface TaskCalendarParams {
  userId: string;
  role: Role;
  schoolId?: string | null;
  classroomId?: string;
}

export interface CloneTaskToClassroomParams {
  taskId: string;
  targetClassroomId: string;
  dueDate?: string | Date | null;
  title?: string;
  requesterId: string;
  role: Role;
  schoolId?: string | null;
}

function serializeToInputJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

export async function resolveTaskRequester(
  userOrUserId?: TaskRequesterInput
): Promise<{ id: string; role: Role; schoolId?: string | null } | null> {
  if (userOrUserId && typeof userOrUserId === "object" && userOrUserId.id) {
    return {
      id: userOrUserId.id,
      role: userOrUserId.role || Role.STUDENT,
      schoolId: userOrUserId.schoolId,
    };
  }
  if (typeof userOrUserId === "string" && userOrUserId.trim()) {
    return prisma.user.findUnique({
      where: { id: userOrUserId.trim() },
      select: { id: true, role: true, schoolId: true },
    });
  }
  return null;
}

export class TaskCrudService {
  /**
   * Lista tarefas com isolamento rigoroso de escopo (Tenant & Classroom isolation).
   */
  async listTasks(classId?: string, userOrUserId?: TaskRequesterInput) {
    const currentUser = await resolveTaskRequester(userOrUserId);
    if (!currentUser) {
      return [];
    }

    let whereClause: Prisma.TaskWhereInput = {};
    const cleanClassId = classId?.trim();

    if (currentUser.role === Role.STUDENT) {
      const studentWithClassrooms = await prisma.user.findUnique({
        where: { id: currentUser.id },
        select: {
          enrolledClassrooms: {
            select: { id: true, code: true, schoolId: true },
          },
        },
      });

      const enrolledClassrooms = studentWithClassrooms?.enrolledClassrooms || [];
      const enrolledIds = enrolledClassrooms.map((c) => c.id);
      const enrolledCodes = enrolledClassrooms.map((c) => c.code.toUpperCase());

      if (enrolledIds.length === 0) {
        return [];
      }

      if (cleanClassId) {
        const targetClass = enrolledClassrooms.find(
          (c) =>
            c.id === cleanClassId ||
            c.code.toUpperCase() === cleanClassId.toUpperCase()
        );

        if (!targetClass) {
          return [];
        }

        whereClause = {
          OR: [
            { classroomId: targetClass.id },
            { classId: targetClass.id },
            { classId: targetClass.code },
          ],
          status: { in: ["APPROVED", "COMPLETED"] },
        };
      } else {
        whereClause = {
          OR: [
            { classroomId: { in: enrolledIds } },
            { classId: { in: [...enrolledIds, ...enrolledCodes] } },
          ],
          status: { in: ["APPROVED", "COMPLETED"] },
        };
      }
    } else if (currentUser.role === Role.TEACHER) {
      if (cleanClassId) {
        const classroom = await prisma.classroom.findFirst({
          where: {
            OR: [
              { id: cleanClassId },
              { code: { equals: cleanClassId.toUpperCase(), mode: "insensitive" } },
            ],
            teacherId: currentUser.id,
          },
          select: { id: true, code: true },
        });

        if (!classroom) {
          return [];
        }

        whereClause = {
          OR: [
            { classroomId: classroom.id },
            { classId: classroom.id },
            { classId: classroom.code },
          ],
        };
      } else {
        const teacherClassrooms = await prisma.classroom.findMany({
          where: { teacherId: currentUser.id },
          select: { id: true, code: true },
        });

        const tIds = teacherClassrooms.map((c) => c.id);
        const tCodes = teacherClassrooms.map((c) => c.code.toUpperCase());

        if (tIds.length === 0) {
          return [];
        }

        whereClause = {
          OR: [
            { classroomId: { in: tIds } },
            { classId: { in: [...tIds, ...tCodes] } },
          ],
        };
      }
    } else if (currentUser.role === Role.SCHOOL) {
      const schoolClassrooms = await prisma.classroom.findMany({
        where: { schoolId: currentUser.schoolId || "" },
        select: { id: true, code: true },
      });

      const sIds = schoolClassrooms.map((c) => c.id);
      const sCodes = schoolClassrooms.map((c) => c.code.toUpperCase());

      if (sIds.length === 0) {
        return [];
      }

      if (cleanClassId) {
        const matched = schoolClassrooms.find(
          (c) =>
            c.id === cleanClassId ||
            c.code.toUpperCase() === cleanClassId.toUpperCase()
        );

        if (!matched) {
          return [];
        }

        whereClause = {
          OR: [
            { classroomId: matched.id },
            { classId: matched.id },
            { classId: matched.code },
          ],
        };
      } else {
        whereClause = {
          OR: [
            { classroomId: { in: sIds } },
            { classId: { in: [...sIds, ...sCodes] } },
          ],
        };
      }
    } else if (currentUser.role === Role.ADMIN) {
      if (cleanClassId) {
        const classroom = await prisma.classroom.findFirst({
          where: {
            OR: [
              { id: cleanClassId },
              { code: { equals: cleanClassId.toUpperCase(), mode: "insensitive" } },
            ],
          },
          select: { id: true, code: true },
        });

        whereClause = {
          OR: [
            { classId: cleanClassId },
            { classroomId: cleanClassId },
            ...(classroom
              ? [{ classroomId: classroom.id }, { classId: classroom.code }]
              : []),
          ],
        };
      } else {
        whereClause = {};
      }
    }

    const tasks = await prisma.task.findMany({
      where: whereClause,
      include: {
        classroom: {
          select: { id: true, name: true, code: true, teacherId: true },
        },
        subject: {
          select: { id: true, name: true, slug: true, icon: true },
        },
        topicRef: {
          select: { id: true, name: true, slug: true },
        },
        submissions: {
          where: { studentId: currentUser.id },
        },
        _count: {
          select: { submissions: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return tasks.map((task) => ({
      ...task,
      mySubmission: Array.isArray(task.submissions)
        ? task.submissions[0] || null
        : undefined,
    }));
  }

  /**
   * Busca os detalhes completos de uma tarefa por ID, incluindo questões do banco,
   * questões autorais e submissões registradas, aplicando validação estrita de escopo.
   */
  async getTaskById(id: string, userOrUserId?: TaskRequesterInput) {
    const currentUser = await resolveTaskRequester(userOrUserId);

    const task = await prisma.task.findUnique({
      where: { id },
      include: {
        classroom: {
          select: {
            id: true,
            name: true,
            code: true,
            teacherId: true,
            schoolId: true,
            students: {
              select: { id: true, name: true, email: true, xp: true },
            },
          },
        },
        subject: {
          select: { id: true, name: true, slug: true, icon: true },
        },
        topicRef: {
          select: { id: true, name: true, slug: true },
        },
        submissions: {
          include: {
            student: {
              select: { id: true, name: true, email: true },
            },
          },
          orderBy: { submittedAt: "desc" },
        },
      },
    });

    if (!task) {
      throw new AppError("Tarefa não encontrada.", 404);
    }

    if (currentUser && currentUser.role === Role.STUDENT && task.classroom) {
      const isEnrolled = task.classroom.students.some(
        (s) => s.id === currentUser.id
      );
      if (!isEnrolled) {
        throw new AppError(
          "Você não tem permissão para visualizar tarefas de outra turma.",
          403
        );
      }
    } else if (currentUser && currentUser.role === Role.TEACHER && task.classroom) {
      if (task.classroom.teacherId !== currentUser.id) {
        throw new AppError(
          "Você não tem permissão para visualizar tarefas desta turma.",
          403
        );
      }
    } else if (currentUser && currentUser.role === Role.SCHOOL && task.classroom) {
      if (task.classroom.schoolId !== currentUser.schoolId) {
        throw new AppError("Esta tarefa pertence a outra instituição.", 403);
      }
    }

    const dbQuestions =
      task.questionIds.length > 0
        ? await prisma.question.findMany({
            where: { id: { in: task.questionIds } },
            include: {
              subjectRef: {
                select: { id: true, name: true, slug: true, icon: true },
              },
              topicRef: {
                select: { id: true, name: true, slug: true },
              },
            },
          })
        : [];

    const questionOrderMap = new Map(dbQuestions.map((q) => [q.id, q]));
    const orderedQuestions = task.questionIds
      .map((qId) => questionOrderMap.get(qId))
      .filter((q): q is NonNullable<typeof q> => Boolean(q));

    const currentUserId =
      currentUser?.id ||
      (typeof userOrUserId === "string" ? userOrUserId : undefined);

    const mySubmission = currentUserId
      ? task.submissions.find((s) => s.studentId === currentUserId) || null
      : null;

    return {
      ...task,
      questions: orderedQuestions,
      mySubmission,
    };
  }

  /**
   * Cria uma tarefa na turma suportando MANUAL_SELECTION, RANDOM_BY_TOPIC, CUSTOM_TEACHER_QUESTIONS e ESSAY.
   */
  async createTask(
    data: CreateTaskPayload,
    filterQuestionsFn?: (
      params: TaskFilterQuestionsParams
    ) => Promise<Array<{ id: string }>>
  ) {
    const {
      title,
      description,
      topic,
      subjectId,
      subject: rawSubjectName,
      topicId,
      creationMode: rawCreationMode,
      difficulty: rawDifficulty,
      year: rawYear,
      total,
      quantity,
      count,
      questionIds: rawQuestionIds = [],
      customQuestions: rawCustomQuestions = [],
      questions: rawInlineQuestions = [],
      dueDate,
      status,
      classId,
      classroomId,
    } = data;

    const resolvedClassIdentifier = (classroomId || classId || "").trim();
    if (!resolvedClassIdentifier) {
      throw new AppError(
        "O ID da turma (classId ou classroomId) é obrigatório.",
        400
      );
    }

    const classroom = await prisma.classroom.findFirst({
      where: {
        OR: [
          { id: resolvedClassIdentifier },
          {
            code: {
              equals: resolvedClassIdentifier.toUpperCase(),
              mode: "insensitive",
            },
          },
        ],
      },
      select: { id: true, code: true, name: true },
    });

    const subjectCandidate = (subjectId || rawSubjectName || "").trim();
    let resolvedSubject = subjectCandidate
      ? await questionService.ensureSubjectSynchronized(subjectCandidate)
      : null;

    const topicCandidate = (topicId || topic || title || "").trim();
    let resolvedTopicRecord = null;

    if (topicCandidate) {
      resolvedTopicRecord = await prisma.topic.findFirst({
        where: {
          OR: [
            { id: topicCandidate },
            { slug: { equals: topicCandidate, mode: "insensitive" } },
            {
              slug: {
                equals: slugifyText(topicCandidate),
                mode: "insensitive",
              },
            },
            { name: { equals: topicCandidate, mode: "insensitive" } },
            { name: { contains: topicCandidate, mode: "insensitive" } },
          ],
          ...(resolvedSubject ? { subjectId: resolvedSubject.id } : {}),
        },
        include: { subject: true },
      });

      if (!resolvedTopicRecord) {
        const lessonMatch = await prisma.lesson.findUnique({
          where: { id: topicCandidate },
        });
        if (lessonMatch?.subjectId) {
          if (!resolvedSubject) {
            resolvedSubject = await questionService.ensureSubjectSynchronized(
              lessonMatch.subjectId
            );
          }
          const refreshedLesson = await prisma.lesson.findUnique({
            where: { id: topicCandidate },
          });
          if (refreshedLesson?.topicId) {
            resolvedTopicRecord = await prisma.topic.findUnique({
              where: { id: refreshedLesson.topicId },
              include: { subject: true },
            });
          }
        }
      }

      if (resolvedTopicRecord && !resolvedSubject) {
        resolvedSubject = resolvedTopicRecord.subject;
      }
    }

    if (!resolvedSubject && topicCandidate) {
      const parts = topicCandidate.split(":");
      if (parts.length > 1) {
        resolvedSubject = await questionService.ensureSubjectSynchronized(
          parts[0].trim()
        );
      }
    }

    if (!resolvedSubject) {
      resolvedSubject =
        (classroom
          ? await questionService.resolveSubject(classroom.name)
          : null) ||
        (await prisma.subject.findFirst({ orderBy: { name: "asc" } }));
      if (resolvedSubject) {
        await questionService.ensureSubjectSynchronized(resolvedSubject.id);
      }
    }

    if (resolvedSubject && !resolvedTopicRecord) {
      const cleanTopicLabel =
        topic?.trim() || title?.trim() || `Geral - ${resolvedSubject.name}`;
      const existingFirstTopic = await prisma.topic.findFirst({
        where: {
          subjectId: resolvedSubject.id,
          OR: [
            { name: { contains: cleanTopicLabel, mode: "insensitive" } },
            { slug: slugifyText(cleanTopicLabel) },
          ],
        },
        include: { subject: true },
      });

      if (existingFirstTopic) {
        resolvedTopicRecord = existingFirstTopic;
      } else {
        resolvedTopicRecord = await prisma.topic.findFirst({
          where: { subjectId: resolvedSubject.id },
          include: { subject: true },
          orderBy: { createdAt: "asc" },
        });
      }
    }

    const resolvedTopicName =
      topic?.trim() ||
      resolvedTopicRecord?.name ||
      title?.trim() ||
      resolvedSubject?.name ||
      "Geral";

    if (!resolvedTopicName) {
      throw new AppError("O tópico ou título da tarefa é obrigatório.", 400);
    }

    const parsedDueDate = dueDate ? new Date(dueDate) : null;
    if (parsedDueDate && Number.isNaN(parsedDueDate.getTime())) {
      throw new AppError("Formato de data de entrega (dueDate) inválido.", 400);
    }

    const normalizedDiff = normalizeDifficulty(rawDifficulty);
    const customQuestionsList =
      Array.isArray(rawCustomQuestions) && rawCustomQuestions.length > 0
        ? rawCustomQuestions
        : Array.isArray(rawInlineQuestions) && rawInlineQuestions.length > 0
        ? rawInlineQuestions
        : [];

    let creationMode:
      | "MANUAL_SELECTION"
      | "RANDOM_BY_TOPIC"
      | "CUSTOM_TEACHER_QUESTIONS"
      | "ESSAY" = "MANUAL_SELECTION";

    const modeUpper = (rawCreationMode || "").toString().trim().toUpperCase();
    if (
      modeUpper === "MANUAL_SELECTION" ||
      modeUpper === "RANDOM_BY_TOPIC" ||
      modeUpper === "CUSTOM_TEACHER_QUESTIONS" ||
      modeUpper === "ESSAY"
    ) {
      creationMode = modeUpper;
    } else if (customQuestionsList.length > 0) {
      creationMode = "CUSTOM_TEACHER_QUESTIONS";
    } else if (Array.isArray(rawQuestionIds) && rawQuestionIds.length > 0) {
      creationMode = "MANUAL_SELECTION";
    } else {
      creationMode = "RANDOM_BY_TOPIC";
    }

    const requestedCount = Number(total ?? quantity ?? count ?? 0);
    let finalQuestionIds: string[] = Array.isArray(rawQuestionIds)
      ? rawQuestionIds.filter(Boolean)
      : [];
    let persistedCustomQuestions: PersistedCustomQuestion[] | null = null;

    if (creationMode === "MANUAL_SELECTION") {
      if (finalQuestionIds.length > 0) {
        const existingQuestions = await prisma.question.findMany({
          where: { id: { in: finalQuestionIds } },
          select: { id: true, subjectId: true, topicId: true },
        });
        if (existingQuestions.length > 0) {
          const validIdSet = new Set(existingQuestions.map((q) => q.id));
          finalQuestionIds = finalQuestionIds.filter((id) => validIdSet.has(id));
          if (!resolvedSubject && existingQuestions[0].subjectId) {
            resolvedSubject = await prisma.subject.findUnique({
              where: { id: existingQuestions[0].subjectId },
            });
          }
        }
      } else {
        const filterResolver =
          filterQuestionsFn ||
          ((p: TaskFilterQuestionsParams) =>
            taskBankService.filterQuestionsForSelection(p));
        const filtered = await filterResolver({
          subjectId: resolvedSubject?.id,
          subject: rawSubjectName || resolvedSubject?.name,
          topicId: resolvedTopicRecord?.id,
          topic,
          year: rawYear,
          difficulty: normalizedDiff,
          limit: requestedCount > 0 ? requestedCount : 10,
        });
        finalQuestionIds = filtered.map((q) => q.id);
      }
    }

    if (creationMode === "RANDOM_BY_TOPIC") {
      finalQuestionIds = await taskBankService.drawRandomQuestionsByTopic({
        initialQuestionIds: finalQuestionIds,
        requestedCount,
        resolvedTopicRecord,
        resolvedSubject,
        normalizedDiff,
        rawYear,
      });
    }

    if (
      creationMode === "CUSTOM_TEACHER_QUESTIONS" ||
      customQuestionsList.length > 0
    ) {
      const persisted = await taskBankService.persistCustomTeacherQuestions({
        customQuestionsList,
        existingQuestionIds: finalQuestionIds,
        resolvedSubject,
        resolvedTopicRecord,
        resolvedTopicName,
        normalizedDiff,
      });
      finalQuestionIds = persisted.questionIds;
      persistedCustomQuestions = persisted.persistedCustomQuestions;
    }

    const computedTotal =
      finalQuestionIds.length > 0
        ? finalQuestionIds.length
        : requestedCount > 0
        ? requestedCount
        : 0;

    return prisma.task.create({
      data: {
        title: title?.trim() || resolvedTopicName,
        description: description?.trim() || null,
        topic: resolvedTopicName,
        subjectId: resolvedSubject?.id || null,
        topicId: resolvedTopicRecord?.id || null,
        creationMode,
        difficulty: normalizedDiff || null,
        total: computedTotal,
        questionIds: finalQuestionIds,
        ...(persistedCustomQuestions
          ? { customQuestions: serializeToInputJson(persistedCustomQuestions) }
          : {}),
        dueDate: parsedDueDate,
        status: status || "APPROVED",
        classId: classroom ? classroom.code : resolvedClassIdentifier,
        classroomId: classroom ? classroom.id : null,
      },
      include: {
        classroom: {
          select: { id: true, name: true, code: true },
        },
        subject: {
          select: { id: true, name: true, slug: true, icon: true },
        },
        topicRef: {
          select: { id: true, name: true, slug: true },
        },
      },
    });
  }

  async updateTask(
    id: string,
    data: UpdateTaskPayload,
    ensureTaskExistsFn?: (taskId: string) => Promise<unknown>
  ) {
    if (ensureTaskExistsFn) {
      await ensureTaskExistsFn(id);
    } else {
      await this.getTaskById(id);
    }

    const parsedDueDate =
      data.dueDate === null
        ? null
        : data.dueDate !== undefined
        ? new Date(data.dueDate)
        : undefined;

    if (
      parsedDueDate instanceof Date &&
      Number.isNaN(parsedDueDate.getTime())
    ) {
      throw new AppError("Formato de data de entrega (dueDate) inválido.", 400);
    }

    return prisma.task.update({
      where: { id },
      data: {
        ...(data.title !== undefined ? { title: data.title.trim() } : {}),
        ...(data.description !== undefined
          ? { description: data.description }
          : {}),
        ...(data.topic !== undefined ? { topic: data.topic.trim() } : {}),
        ...(data.subjectId !== undefined ? { subjectId: data.subjectId } : {}),
        ...(data.topicId !== undefined ? { topicId: data.topicId } : {}),
        ...(data.creationMode !== undefined
          ? { creationMode: data.creationMode }
          : {}),
        ...(data.difficulty !== undefined
          ? { difficulty: normalizeDifficulty(data.difficulty) || null }
          : {}),
        ...(data.total !== undefined ? { total: Number(data.total) } : {}),
        ...(data.questionIds !== undefined
          ? { questionIds: data.questionIds }
          : {}),
        ...(data.customQuestions !== undefined
          ? { customQuestions: serializeToInputJson(data.customQuestions) }
          : {}),
        ...(parsedDueDate !== undefined ? { dueDate: parsedDueDate } : {}),
        ...(data.classId !== undefined ? { classId: data.classId } : {}),
        ...(data.classroomId !== undefined
          ? { classroomId: data.classroomId }
          : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
      },
      include: {
        classroom: {
          select: { id: true, name: true, code: true },
        },
        subject: {
          select: { id: true, name: true, slug: true, icon: true },
        },
        topicRef: {
          select: { id: true, name: true, slug: true },
        },
      },
    });
  }

  async deleteTask(
    id: string,
    ensureTaskExistsFn?: (taskId: string) => Promise<unknown>
  ) {
    if (ensureTaskExistsFn) {
      await ensureTaskExistsFn(id);
    } else {
      await this.getTaskById(id);
    }

    await prisma.task.delete({
      where: { id },
    });

    return { message: "Tarefa excluída com sucesso." };
  }

  /**
   * Agenda / Calendário Unificado de Entregas de Turmas (TEACHER, SCHOOL ou STUDENT).
   */
  async getTaskCalendar(params: TaskCalendarParams) {
    if (!params.userId) {
      throw new AppError("Usuário não autenticado.", 401);
    }

    let whereClassroom: Prisma.ClassroomWhereInput = {};
    if (params.role === Role.STUDENT) {
      whereClassroom = { students: { some: { id: params.userId } } };
    } else if (params.role === Role.TEACHER) {
      whereClassroom = { teacherId: params.userId };
    } else if (params.role === Role.SCHOOL) {
      whereClassroom = params.schoolId
        ? { schoolId: params.schoolId }
        : { id: "__none__" };
    }

    const classrooms = await prisma.classroom.findMany({
      where: {
        ...whereClassroom,
        ...(params.classroomId ? { id: params.classroomId } : {}),
      },
      select: {
        id: true,
        name: true,
        code: true,
        _count: { select: { students: true } },
      },
    });

    const classroomIds = classrooms.map((c) => c.id);
    if (classroomIds.length === 0) {
      return {
        classrooms: [],
        items: [],
        summary: { total: 0, overdue: 0, today: 0, upcoming: 0 },
      };
    }

    const tasks = await prisma.task.findMany({
      where: {
        OR: [
          { classroomId: { in: classroomIds } },
          { classId: { in: classroomIds } },
        ],
        status: { not: "COMPLETED" },
      },
      include: {
        classroom: {
          select: {
            id: true,
            name: true,
            code: true,
            _count: { select: { students: true } },
          },
        },
        subject: { select: { id: true, name: true, slug: true } },
        submissions:
          params.role === Role.STUDENT
            ? {
                where: { studentId: params.userId },
                select: { id: true, accuracyPercent: true, submittedAt: true },
              }
            : { select: { id: true } },
        essaySubmissions:
          params.role === Role.STUDENT
            ? {
                where: { studentId: params.userId },
                select: { id: true, status: true, finalScore: true },
              }
            : { select: { id: true } },
      },
      orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
    });

    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    );
    const endOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      23,
      59,
      59,
      999
    );

    let overdue = 0;
    let today = 0;
    let upcoming = 0;

    const items = tasks.map((task) => {
      const completedByStudent = taskEssayService.hasStudentDeliveredTask({
        isStudentRole: params.role === Role.STUDENT,
        objectiveSubmissionsCount: task.submissions.length,
        essaySubmissionsCount: task.essaySubmissions.length,
      });

      let scheduleState:
        | "COMPLETED"
        | "OVERDUE"
        | "TODAY"
        | "UPCOMING"
        | "NO_DATE" = "NO_DATE";

      if (completedByStudent) {
        scheduleState = "COMPLETED";
      } else if (task.dueDate) {
        if (task.dueDate < startOfToday) {
          scheduleState = "OVERDUE";
          overdue += 1;
        } else if (task.dueDate <= endOfToday) {
          scheduleState = "TODAY";
          today += 1;
        } else {
          scheduleState = "UPCOMING";
          upcoming += 1;
        }
      } else {
        upcoming += 1;
      }

      const submissionCount = taskEssayService.countCombinedTaskSubmissions({
        objectiveSubmissionsCount: task.submissions.length,
        essaySubmissionsCount: task.essaySubmissions.length,
      });
      const totalStudents = task.classroom?._count?.students ?? 0;

      return {
        id: task.id,
        title: task.title || task.topic,
        topic: task.topic,
        description: task.description,
        dueDate: task.dueDate,
        status: task.status,
        creationMode: task.creationMode,
        difficulty: task.difficulty,
        totalQuestions: task.total || task.questionIds?.length || 0,
        classroom: task.classroom
          ? {
              id: task.classroom.id,
              name: task.classroom.name,
              code: task.classroom.code,
              studentsCount: totalStudents,
            }
          : null,
        subject: task.subject,
        scheduleState,
        completedByStudent,
        submissionCount,
        totalStudents,
      };
    });

    return {
      classrooms: classrooms.map((c) => ({
        id: c.id,
        name: c.name,
        code: c.code,
        studentsCount: c._count.students,
      })),
      items,
      summary: {
        total: items.length,
        overdue,
        today,
        upcoming,
      },
    };
  }

  /**
   * Clona uma tarefa/lista existente para outra turma (ajustando título e prazo opcionalmente).
   */
  async cloneTaskToClassroom(params: CloneTaskToClassroomParams) {
    if (!params.targetClassroomId) {
      throw new AppError(
        "Selecione a turma de destino para clonar a atividade.",
        400
      );
    }

    const [sourceTask, targetRoom] = await Promise.all([
      prisma.task.findUnique({ where: { id: params.taskId } }),
      prisma.classroom.findUnique({
        where: { id: params.targetClassroomId },
        select: {
          id: true,
          name: true,
          teacherId: true,
          schoolId: true,
          students: { select: { id: true } },
        },
      }),
    ]);

    if (!sourceTask) {
      throw new AppError("Tarefa de origem não encontrada.", 404);
    }
    if (!targetRoom) {
      throw new AppError("Turma de destino não encontrada.", 404);
    }

    const canClone =
      params.role === Role.ADMIN ||
      targetRoom.teacherId === params.requesterId ||
      (params.role === Role.SCHOOL && targetRoom.schoolId === params.schoolId);

    if (!canClone) {
      throw new AppError(
        "Você não tem permissão para atribuir tarefas nesta turma de destino.",
        403
      );
    }

    let parsedDueDate: Date | null = sourceTask.dueDate;
    if (params.dueDate !== undefined) {
      if (params.dueDate === null || params.dueDate === "") {
        parsedDueDate = null;
      } else {
        const candidate = new Date(params.dueDate);
        if (Number.isNaN(candidate.getTime())) {
          throw new AppError("Data de entrega (dueDate) inválida.", 400);
        }
        parsedDueDate = candidate;
      }
    }

    const cloned = await prisma.task.create({
      data: {
        title:
          params.title?.trim() ||
          `${sourceTask.title || sourceTask.topic} (Cópia)`,
        description: sourceTask.description,
        topic: sourceTask.topic,
        subjectId: sourceTask.subjectId,
        topicId: sourceTask.topicId,
        creationMode: sourceTask.creationMode,
        difficulty: sourceTask.difficulty,
        total: sourceTask.total,
        questionIds: sourceTask.questionIds,
        ...(sourceTask.customQuestions !== null
          ? {
              customQuestions: serializeToInputJson(sourceTask.customQuestions),
            }
          : {}),
        dueDate: parsedDueDate,
        status: "APPROVED",
        classId: targetRoom.id,
        classroomId: targetRoom.id,
      },
      include: {
        classroom: { select: { id: true, name: true, code: true } },
        subject: { select: { id: true, name: true, slug: true } },
      },
    });

    try {
      const studentIds = targetRoom.students.map((s) => s.id);
      if (studentIds.length > 0) {
        await realtimeNotificationService.notifyUsers(studentIds, {
          type: "NEW_TASK",
          title: `Nova atividade em ${targetRoom.name}`,
          body: cloned.title,
          route: `/classes/${targetRoom.id}`,
        });
      }
    } catch {
      // Não-bloqueante
    }

    return cloned;
  }
}

export const taskCrudService = new TaskCrudService();
