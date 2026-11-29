import { Role } from "@prisma/client";
import { tool } from "ai";
import { z } from "zod";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../errors/AppError";
import { classroomAnalyticsService } from "../../services/classroom-analytics.service";

export interface ClassroomToolActor {
  userId: string;
  role: Role;
  schoolId?: string | null;
}

/**
 * Valida estritamente se o usuário autenticado (TEACHER, SCHOOL ou ADMIN) possui
 * permissão sobre a turma e a escola solicitada (Tenant & Classroom Isolation).
 */
export async function assertClassroomScopeAccess(
  classroomId: string,
  actor: ClassroomToolActor
) {
  if (!classroomId) {
    throw new AppError("O identificador da turma (classroomId) é obrigatório.", 400);
  }

  if (actor.role === Role.STUDENT) {
    throw new AppError(
      "Apenas professores e coordenação escolar têm acesso ao diagnóstico pedagógico da turma.",
      403
    );
  }

  const classroom = await prisma.classroom.findUnique({
    where: { id: classroomId },
    include: {
      teacher: { select: { id: true, name: true, email: true } },
      students: {
        select: {
          id: true,
          name: true,
          email: true,
          xp: true,
          currentStreak: true,
          longestStreak: true,
          lastStudyDate: true,
        },
      },
    },
  });

  if (!classroom) {
    throw new AppError("Turma não encontrada.", 404);
  }

  const isTeacherOwner = classroom.teacherId === actor.userId;
  const isSameSchool =
    Boolean(actor.schoolId) &&
    Boolean(classroom.schoolId) &&
    actor.schoolId === classroom.schoolId;

  if (actor.role === Role.TEACHER && !isTeacherOwner && !isSameSchool) {
    throw new AppError("Você não tem permissão para acessar métricas desta turma.", 403);
  }

  if (
    actor.role === Role.SCHOOL &&
    classroom.schoolId &&
    actor.schoolId !== classroom.schoolId
  ) {
    throw new AppError("Esta turma pertence a outra instituição de ensino.", 403);
  }

  if (
    actor.role === Role.ADMIN &&
    actor.schoolId &&
    classroom.schoolId &&
    actor.schoolId !== classroom.schoolId
  ) {
    throw new AppError("Esta turma pertence a outra instituição de ensino.", 403);
  }

  return classroom;
}

/**
 * Tool 1: Consulta métricas de desempenho e mapa de calor de dificuldades da turma via `classroom-analytics.service.ts`.
 */
export async function executeGetClassroomPerformanceMetrics(
  classroomId: string,
  actor: ClassroomToolActor
) {
  const classroom = await assertClassroomScopeAccess(classroomId, actor);

  const [heatmap, benchmark] = await Promise.all([
    classroomAnalyticsService.getDifficultyHeatmap({
      classroomId: classroom.id,
      requesterId: actor.userId,
      role: actor.role,
      schoolId: actor.schoolId,
    }),
    classroomAnalyticsService.getAnonymousBenchmark({
      classroomId: classroom.id,
      requesterId: actor.userId,
      role: actor.role,
      schoolId: actor.schoolId,
    }),
  ]);

  return {
    classroomId: classroom.id,
    classroomName: classroom.name,
    subject: "Geral",
    studentsCount: classroom.students.length,
    classAverageAccuracyPercent: benchmark.classAverageAccuracyPercent,
    classTop25AccuracyPercent: benchmark.classTop25AccuracyPercent,
    totalAnalyzedAttempts: heatmap.totalAnalyzedAttempts ?? 0,
    criticalTopicsCount: heatmap.criticalCount ?? 0,
    warningTopicsCount: heatmap.warningCount ?? 0,
    weakCells: heatmap.cells.slice(0, 8),
  };
}

/**
 * Tool 2: Identifica alunos da turma com queda de engajamento/streak, inatividade ou baixa acurácia.
 */
export async function executeGetAtRiskStudents(
  classroomId: string,
  actor: ClassroomToolActor
) {
  const classroom = await assertClassroomScopeAccess(classroomId, actor);
  const studentIds = classroom.students.map((s) => s.id);

  if (studentIds.length === 0) {
    return {
      classroomId: classroom.id,
      classroomName: classroom.name,
      totalStudents: 0,
      atRiskStudents: [],
    };
  }

  const attempts = await prisma.questionAttempt.findMany({
    where: { userId: { in: studentIds } },
    select: {
      userId: true,
      isCorrect: true,
    },
  });

  const statsByStudent = new Map<string, { total: number; correct: number }>();
  for (const att of attempts) {
    const cur = statsByStudent.get(att.userId) || { total: 0, correct: 0 };
    cur.total += 1;
    if (att.isCorrect) cur.correct += 1;
    statsByStudent.set(att.userId, cur);
  }

  const nowMs = Date.now();
  const atRiskStudents: Array<{
    studentId: string;
    name: string;
    email: string;
    accuracyPercent: number | null;
    currentStreak: number;
    daysInactive: number | null;
    riskLevel: "HIGH" | "MEDIUM";
    reasons: string[];
  }> = [];

  for (const student of classroom.students) {
    const st = statsByStudent.get(student.id) || { total: 0, correct: 0 };
    const accuracyPercent =
      st.total > 0 ? Math.round((st.correct / st.total) * 100) : null;

    const daysInactive = student.lastStudyDate
      ? Math.max(
          0,
          Math.floor(
            (nowMs - new Date(student.lastStudyDate).getTime()) /
              (1000 * 60 * 60 * 24)
          )
        )
      : null;

    const reasons: string[] = [];
    let isHighRisk = false;

    if (daysInactive === null && st.total === 0) {
      reasons.push("Ainda não realizou questões práticas na plataforma");
      isHighRisk = true;
    } else if (daysInactive !== null && daysInactive >= 5) {
      reasons.push(`Sem atividade registrada há ${daysInactive} dias`);
      if (daysInactive >= 10) isHighRisk = true;
    }

    if (accuracyPercent !== null && accuracyPercent < 50) {
      reasons.push(`Taxa de acerto baixa (${accuracyPercent}% em ${st.total} questões)`);
      if (accuracyPercent < 38) isHighRisk = true;
    }

    if (student.longestStreak >= 4 && student.currentStreak === 0) {
      reasons.push(
        `Quebra de ofensiva (recorde de ${student.longestStreak} dias, atual 0)`
      );
    }

    if (reasons.length > 0) {
      atRiskStudents.push({
        studentId: student.id,
        name: student.name,
        email: student.email,
        accuracyPercent,
        currentStreak: student.currentStreak,
        daysInactive,
        riskLevel: isHighRisk ? "HIGH" : "MEDIUM",
        reasons,
      });
    }
  }

  atRiskStudents.sort((a, b) => {
    if (a.riskLevel !== b.riskLevel) return a.riskLevel === "HIGH" ? -1 : 1;
    return (a.accuracyPercent ?? 0) - (b.accuracyPercent ?? 0);
  });

  return {
    classroomId: classroom.id,
    classroomName: classroom.name,
    totalStudents: classroom.students.length,
    atRiskStudents: atRiskStudents.slice(0, 15),
  };
}

/**
 * Tool 3: Busca questões reais no banco do ENEM (e questões autorais da mesma escola) para compor lista de reforço sobre os tópicos fracos.
 */
export async function executeFindQuestionsByWeakTopics(
  params: {
    topics: string[];
    subjects?: string[];
    limit?: number;
  },
  actor: ClassroomToolActor
) {
  const limit = Math.min(Math.max(Number(params.limit) || 8, 1), 20);
  const cleanTopics = (params.topics || [])
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
  const cleanSubjects = (params.subjects || [])
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const orFilters: any[] = [];
  for (const topic of cleanTopics) {
    orFilters.push({ topic: { contains: topic, mode: "insensitive" } });
    orFilters.push({ text: { contains: topic, mode: "insensitive" } });
  }
  for (const subj of cleanSubjects) {
    orFilters.push({ subject: { contains: subj, mode: "insensitive" } });
  }

  let questions = await prisma.question.findMany({
    where: {
      ...(orFilters.length > 0 ? { OR: orFilters } : {}),
    },
    orderBy: [{ errorRate: "desc" }, { year: "desc" }],
    take: limit,
    select: {
      id: true,
      year: true,
      subject: true,
      area: true,
      topic: true,
      difficulty: true,
      errorRate: true,
      text: true,
    },
  });

  // Se o filtro específico de tópico trouxe menos questões que o esperado, complementa com questões do banco
  if (questions.length < Math.min(limit, 5)) {
    const existingIds = questions.map((q) => q.id);
    const fallbackQuestions = await prisma.question.findMany({
      where: {
        ...(existingIds.length > 0 ? { id: { notIn: existingIds } } : {}),
      },
      orderBy: [{ year: "desc" }],
      take: limit - questions.length,
      select: {
        id: true,
        year: true,
        subject: true,
        area: true,
        topic: true,
        difficulty: true,
        errorRate: true,
        text: true,
      },
    });
    questions = [...questions, ...fallbackQuestions];
  }

  return questions.map((q) => ({
    id: q.id,
    year: q.year,
    subject: q.subject,
    topic: q.topic || `Tópico geral de ${q.subject}`,
    difficulty: q.difficulty || "MEDIUM",
    errorRate: q.errorRate ?? 50,
    text: q.text.length > 260 ? `${q.text.slice(0, 257)}...` : q.text,
  }));
}

/**
 * Constrói o conjunto de tools do Vercel AI SDK vinculadas estritamente ao escopo do professor/escola autenticado.
 */
export function createClassroomAnalystTools(
  actor: ClassroomToolActor,
  defaultClassroomId?: string,
  onToolUsed?: (toolName: string) => void
) {
  const record = (name: string) => onToolUsed?.(name);

  return {
    getClassroomPerformanceMetrics: tool({
      description:
        "Consulta a média de acertos da turma, o percentil 75 e o mapa de calor de dificuldades por matéria e tópico via classroom-analytics.service.ts.",
      inputSchema: z.object({
        classroomId: z
          .string()
          .optional()
          .describe("O ID da turma a ser analisada."),
      }),
      execute: async (input) => {
        record("getClassroomPerformanceMetrics");
        const targetId = input.classroomId || defaultClassroomId || "";
        return executeGetClassroomPerformanceMetrics(targetId, actor);
      },
    }),

    getAtRiskStudents: tool({
      description:
        "Identifica alunos matriculados na turma que apresentam queda de engajamento, quebra de ofensiva (streak), dias de inatividade ou baixa taxa de acerto.",
      inputSchema: z.object({
        classroomId: z
          .string()
          .optional()
          .describe("O ID da turma a ser analisada."),
      }),
      execute: async (input) => {
        record("getAtRiskStudents");
        const targetId = input.classroomId || defaultClassroomId || "";
        return executeGetAtRiskStudents(targetId, actor);
      },
    }),

    findQuestionsByWeakTopics: tool({
      description:
        "Busca questões reais no banco do ENEM alinhadas aos tópicos críticos da turma para compor uma lista de exercícios de reforço no TaskBuilderModal.",
      inputSchema: z.object({
        topics: z
          .array(z.string())
          .min(1)
          .describe("Lista de tópicos ou matérias críticas da turma."),
        limit: z
          .number()
          .int()
          .min(1)
          .max(15)
          .optional()
          .default(8)
          .describe("Quantidade máxima de questões sugeridas."),
      }),
      execute: async (input) => {
        record("findQuestionsByWeakTopics");
        return executeFindQuestionsByWeakTopics(
          { topics: input.topics, limit: input.limit },
          actor
        );
      },
    }),
  };
}
