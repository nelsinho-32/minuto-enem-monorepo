import { tool } from "ai";
import { z } from "zod";
import { prisma } from "../../lib/prisma";
import { studyPlanService } from "../../services/study-plan.service";
import { findSimilarEnemQuestions } from "../embeddings.service";

export const STUDENT_TOOL_LABELS: Record<string, string> = {
  getStudentWeakTopics: "Consultou seus erros recentes e tópicos críticos",
  getStudentTriAndSisuGoal: "Consultou seu histórico TRI e meta de curso no SISU",
  getQuestionContext: "Consultou o enunciado, alternativas e gabarito da questão",
  suggestStudyPlanAdjustment: "Consultou e sugeriu ajustes no seu cronograma semanal",
  findSimilarEnemQuestions:
    "Buscou questões oficiais similares por embedding semântico (2024–2026)",
};

const OPTION_LETTERS = ["A", "B", "C", "D", "E"];

/**
 * Executa a consulta real dos tópicos com maior taxa de erro do aluno autenticado.
 * Isolamento estrito: `authenticatedUserId` vem sempre do token JWT verificado.
 */
export async function executeGetStudentWeakTopics(
  authenticatedUserId: string,
  params: { subjectFilter?: string; limit?: number } = {}
) {
  const limit = Math.min(Math.max(Number(params.limit) || 5, 1), 10);
  const subjectFilter = params.subjectFilter?.trim();

  try {
    const attempts = await prisma.questionAttempt.findMany({
      where: {
        userId: authenticatedUserId,
        ...(subjectFilter
          ? {
              question: {
                subject: { contains: subjectFilter, mode: "insensitive" },
              },
            }
          : {}),
      },
      take: 250,
      orderBy: { createdAt: "desc" },
      include: {
        question: {
          select: {
            subject: true,
            area: true,
            topic: true,
          },
        },
      },
    });

    const topicMap = new Map<
      string,
      {
        subject: string;
        area: string;
        topic: string;
        totalAttempts: number;
        wrongAttempts: number;
      }
    >();

    for (const att of attempts) {
      const subject = att.question?.subject || "Geral";
      const area = att.question?.area || "Geral";
      const topic = att.question?.topic || `Tópicos gerais de ${subject}`;
      const key = `${subject}::${topic}`;

      const entry = topicMap.get(key) || {
        subject,
        area,
        topic,
        totalAttempts: 0,
        wrongAttempts: 0,
      };

      entry.totalAttempts += 1;
      if (!att.isCorrect) {
        entry.wrongAttempts += 1;
      }
      topicMap.set(key, entry);
    }

    const weakTopics = Array.from(topicMap.values())
      .map((item) => ({
        ...item,
        errorRatePercent:
          item.totalAttempts > 0
            ? Math.round((item.wrongAttempts / item.totalAttempts) * 100)
            : 0,
      }))
      .filter((item) => item.wrongAttempts > 0)
      .sort(
        (a, b) =>
          b.errorRatePercent - a.errorRatePercent ||
          b.wrongAttempts - a.wrongAttempts
      )
      .slice(0, limit);

    const dueSpacedRepetitionCount = await prisma.spacedRepetition.count({
      where: {
        userId: authenticatedUserId,
        nextReviewDate: { lte: new Date() },
      },
    });

    return {
      totalAnalyzedAttempts: attempts.length,
      dueSpacedRepetitionCount,
      weakTopics,
    };
  } catch {
    return {
      totalAnalyzedAttempts: 0,
      dueSpacedRepetitionCount: 0,
      weakTopics: [] as Array<{
        subject: string;
        area: string;
        topic: string;
        totalAttempts: number;
        wrongAttempts: number;
        errorRatePercent: number;
      }>,
    };
  }
}

/**
 * Consulta o histórico TRI recente e a meta de curso/instituição no SISU do aluno autenticado.
 */
export async function executeGetStudentTriAndSisuGoal(
  authenticatedUserId: string
) {
  try {
    const student = await prisma.user.findUnique({
      where: { id: authenticatedUserId },
      select: {
        name: true,
        targetCourse: true,
        targetInstitution: true,
        targetModality: true,
        targetScore: true,
        triHistory: true,
        xp: true,
        currentStreak: true,
        dailyStudyGoalMinutes: true,
        weeklyStudyGoalMinutes: true,
      },
    });

    const rawTriHistory = Array.isArray(student?.triHistory)
      ? (student?.triHistory as Array<Record<string, unknown>>)
      : [];
    const recentTriScores = rawTriHistory
      .slice(-5)
      .map((entry) => Number(entry?.score || entry?.triScore || 0))
      .filter((n) => Number.isFinite(n) && n > 0);

    const latestTriScore =
      recentTriScores.length > 0
        ? recentTriScores[recentTriScores.length - 1]
        : null;
    const averageRecentTri =
      recentTriScores.length > 0
        ? Math.round(
            recentTriScores.reduce((acc, val) => acc + val, 0) /
              recentTriScores.length
          )
        : null;

    const targetCutoffScore = student?.targetScore ?? 720;
    const currentReferenceScore = averageRecentTri ?? latestTriScore ?? 550;
    const gapToCutoff = Math.max(0, targetCutoffScore - currentReferenceScore);

    return {
      studentName: student?.name || "Estudante",
      targetCourse: student?.targetCourse || "Curso ENEM / SISU",
      targetInstitution: student?.targetInstitution || "Universidade Federal",
      targetModality: student?.targetModality || "AC",
      targetCutoffScore,
      latestTriScore,
      averageRecentTri,
      gapToCutoff,
      currentStreak: student?.currentStreak ?? 0,
      xp: student?.xp ?? 0,
      dailyStudyGoalMinutes: student?.dailyStudyGoalMinutes ?? 60,
      weeklyStudyGoalMinutes: student?.weeklyStudyGoalMinutes ?? 360,
    };
  } catch {
    return {
      studentName: "Estudante",
      targetCourse: "Curso ENEM / SISU",
      targetInstitution: "Universidade Federal",
      targetModality: "AC",
      targetCutoffScore: 720,
      latestTriScore: null,
      averageRecentTri: null,
      gapToCutoff: 170,
      currentStreak: 0,
      xp: 0,
      dailyStudyGoalMinutes: 60,
      weeklyStudyGoalMinutes: 360,
    };
  }
}

/**
 * Busca o enunciado, alternativas, gabarito, explicação e a última resposta do aluno autenticado para uma questão específica.
 */
export async function executeGetQuestionContext(
  authenticatedUserId: string,
  params: { questionId: string; hideCorrectAnswer?: boolean }
) {
  try {
    const question = await prisma.question.findUnique({
      where: { id: params.questionId },
      select: {
        id: true,
        year: true,
        area: true,
        subject: true,
        topic: true,
        difficulty: true,
        text: true,
        options: true,
        correctAnswer: true,
        explanation: true,
        errorRate: true,
      },
    });

    if (!question) {
      return {
        found: false,
        questionId: params.questionId,
        message: "Questão não encontrada no banco de itens.",
      };
    }

    const lastAttempt = await prisma.questionAttempt.findFirst({
      where: {
        userId: authenticatedUserId,
        questionId: question.id,
      },
      orderBy: { createdAt: "desc" },
      select: {
        selectedAnswer: true,
        isCorrect: true,
        timeSpentMs: true,
        createdAt: true,
      },
    });

    const rawOptions = Array.isArray(question.options)
      ? (question.options as unknown[])
      : [];
    const formattedOptions = rawOptions.map((opt, idx) => {
      const text =
        typeof opt === "string"
          ? opt
          : typeof (opt as any)?.text === "string"
          ? (opt as any).text
          : JSON.stringify(opt);
      return {
        index: idx,
        letter: OPTION_LETTERS[idx] || String(idx + 1),
        text,
      };
    });

    return {
      found: true,
      id: question.id,
      year: question.year,
      area: question.area,
      subject: question.subject,
      topic: question.topic || `Tópico geral de ${question.subject}`,
      difficulty: question.difficulty || "Média",
      errorRatePercent: question.errorRate ?? 50,
      statement: question.text,
      options: formattedOptions,
      correctAnswerIndex: params.hideCorrectAnswer ? null : question.correctAnswer,
      correctAnswerLetter: params.hideCorrectAnswer
        ? null
        : OPTION_LETTERS[question.correctAnswer] || "A",
      officialExplanation: params.hideCorrectAnswer ? null : question.explanation,
      studentLastAttempt: lastAttempt
        ? {
            selectedOptionIndex: lastAttempt.selectedAnswer,
            selectedOptionLetter:
              OPTION_LETTERS[lastAttempt.selectedAnswer] || "?",
            isCorrect: lastAttempt.isCorrect,
            timeSpentSeconds: lastAttempt.timeSpentMs
              ? Math.round(lastAttempt.timeSpentMs / 1000)
              : null,
          }
        : null,
    };
  } catch {
    return {
      found: false,
      questionId: params.questionId,
      message: "Questão temporariamente indisponível.",
    };
  }
}

/**
 * Gera uma sugestão estruturada de blocos de estudo para a semana priorizando os tópicos fracos do aluno autenticado.
 */
export async function executeSuggestStudyPlanAdjustment(
  authenticatedUserId: string,
  params: { dailyMinutes?: number; focusSubject?: string } = {}
) {
  const [weakData, currentPlan, triGoal] = await Promise.all([
    executeGetStudentWeakTopics(authenticatedUserId, {
      subjectFilter: params.focusSubject,
      limit: 4,
    }),
    studyPlanService.getCurrentWeekPlan(authenticatedUserId).catch(() => ({
      weekStart: new Date().toISOString().slice(0, 10),
      progressPercent: 0,
    })),
    executeGetStudentTriAndSisuGoal(authenticatedUserId),
  ]);

  const dailyMinutes = Math.min(
    Math.max(Number(params.dailyMinutes) || triGoal.dailyStudyGoalMinutes || 60, 30),
    240
  );
  const blockMinutes = Math.max(20, Math.round(dailyMinutes / 2));

  const prioritySubjects =
    weakData.weakTopics.length > 0
      ? weakData.weakTopics.map((w) => ({
          subject: w.subject,
          topic: w.topic,
          errorRatePercent: w.errorRatePercent,
        }))
      : [
          {
            subject: params.focusSubject || "Matemática",
            topic: "Porcentagem, Funções e Interpretação de Gráficos",
            errorRatePercent: 45,
          },
          {
            subject: "Redação",
            topic: "Competência 3 e Proposta de Intervenção (C5)",
            errorRatePercent: 35,
          },
          {
            subject: "Natureza",
            topic: "Ecologia, Eletrodinâmica e Estequiometria",
            errorRatePercent: 40,
          },
        ];

  const suggestedWeeklyBlocks = [
    {
      day: "Segunda e Quarta",
      durationMinutes: blockMinutes,
      focus: `${prioritySubjects[0].subject}: ${prioritySubjects[0].topic}`,
      strategy:
        "Teoria ativa + bateria de 10 questões comentadas focadas nos distratores que você mais errou.",
    },
    {
      day: "Terça e Quinta",
      durationMinutes: blockMinutes,
      focus: prioritySubjects[1]
        ? `${prioritySubjects[1].subject}: ${prioritySubjects[1].topic}`
        : `Revisão Espaçada SM-2 (${weakData.dueSpacedRepetitionCount} itens pendentes)`,
      strategy:
        "Resolução cronometrada (3 min/questão) seguida de fichamento no Caderno de Erros.",
    },
    {
      day: "Sexta-feira",
      durationMinutes: blockMinutes,
      focus: prioritySubjects[2]
        ? `${prioritySubjects[2].subject}: ${prioritySubjects[2].topic}`
        : "Revisão Espaçada (SM-2) + Simulado de Coerência TRI",
      strategy:
        "Priorizar questões fáceis e médias para elevar a consistência psicométrica da sua nota TRI.",
    },
    {
      day: "Fim de Semana",
      durationMinutes: dailyMinutes,
      focus: `Oficina de Redação Nota 1000 + Mini-Simulado focado em ${triGoal.targetCourse}`,
      strategy:
        "Treino de prova para reduzir o gap de pontos até a nota de corte do SISU.",
    },
  ];

  return {
    weekStart: currentPlan.weekStart,
    currentPlanProgressPercent: currentPlan.progressPercent,
    recommendedDailyMinutes: dailyMinutes,
    dueSpacedRepetitionCount: weakData.dueSpacedRepetitionCount,
    priorityWeakTopics: prioritySubjects,
    suggestedWeeklyBlocks,
  };
}

/**
 * Constrói o conjunto de tools do Vercel AI SDK vinculadas estritamente ao `authenticatedUserId` do JWT.
 */
export function createStudentTutorTools(
  authenticatedUserId: string,
  options: {
    stillSolving?: boolean;
    onToolUsed?: (toolName: string) => void;
  } = {}
) {
  const recordTool = (name: string) => {
    options.onToolUsed?.(name);
  };

  return {
    getStudentWeakTopics: tool({
      description:
        "Consulta os tópicos e matérias com maior taxa de erro recente do aluno logado, além da fila de revisão espaçada (SM-2). Use quando o aluno perguntar 'por onde devo estudar?', 'quais são meus pontos fracos?' ou pedir diagnóstico de erros.",
      inputSchema: z.object({
        subjectFilter: z
          .string()
          .optional()
          .describe("Filtra opcionalmente por matéria (ex: Matemática, Química, Física)."),
        limit: z
          .number()
          .int()
          .min(1)
          .max(10)
          .optional()
          .default(5)
          .describe("Quantidade máxima de tópicos críticos a retornar."),
      }),
      execute: async (input) => {
        recordTool("getStudentWeakTopics");
        return executeGetStudentWeakTopics(authenticatedUserId, input);
      },
    }),

    getStudentTriAndSisuGoal: tool({
      description:
        "Consulta o histórico recente de nota TRI do aluno logado, seu curso e instituição alvo no SISU e a distância atual para a nota de corte.",
      inputSchema: z.object({
        includeDetails: z
          .boolean()
          .optional()
          .default(true)
          .describe("Se verdadeiro, retorna detalhes completos da meta SISU e ofensiva."),
      }),
      execute: async () => {
        recordTool("getStudentTriAndSisuGoal");
        return executeGetStudentTriAndSisuGoal(authenticatedUserId);
      },
    }),

    getQuestionContext: tool({
      description:
        "Busca o enunciado completo, alternativas (A a E), matéria, tópico, gabarito e a alternativa marcada pelo aluno em uma questão específica pelo ID. Use sempre que o aluno perguntar 'por que errei essa questão?' ou pedir ajuda em um questionId.",
      inputSchema: z.object({
        questionId: z
          .string()
          .min(1)
          .describe("O ID da questão do ENEM que o aluno está revisando ou resolvendo."),
      }),
      execute: async (input) => {
        recordTool("getQuestionContext");
        return executeGetQuestionContext(authenticatedUserId, {
          questionId: input.questionId,
          hideCorrectAnswer: Boolean(options.stillSolving),
        });
      },
    }),

    suggestStudyPlanAdjustment: tool({
      description:
        "Gera uma sugestão estruturada de ajustes nos blocos semanais de estudo do aluno com base nos seus tópicos de maior erro, revisões SM-2 pendentes e meta SISU.",
      inputSchema: z.object({
        dailyMinutes: z
          .number()
          .int()
          .min(30)
          .max(240)
          .optional()
          .default(60)
          .describe("Tempo diário disponível de estudo em minutos."),
        focusSubject: z
          .string()
          .optional()
          .describe("Matéria opcional que o aluno deseja priorizar na semana."),
      }),
      execute: async (input) => {
        recordTool("suggestStudyPlanAdjustment");
        return executeSuggestStudyPlanAdjustment(authenticatedUserId, input);
      },
    }),

    findSimilarEnemQuestions: tool({
      description:
        "Busca questões oficiais do ENEM (2024–2026 Regular Caderno Azul e banco de itens) semanticamente similares à questão ou tópico em que o aluno teve dúvida/erro, usando embeddings (text-embedding-004) e priorizando a Zona Verde TRI.",
      inputSchema: z.object({
        questionId: z
          .string()
          .optional()
          .describe("ID da questão de referência que o aluno errou ou está estudando."),
        queryText: z
          .string()
          .optional()
          .describe("Texto, conceito ou habilidade a buscar semanticamente."),
        subject: z
          .string()
          .optional()
          .describe("Matéria opcional (ex.: Matemática, Química, Biologia)."),
        topic: z
          .string()
          .optional()
          .describe("Tópico específico opcional."),
        limit: z
          .number()
          .int()
          .min(1)
          .max(6)
          .optional()
          .default(3)
          .describe("Quantidade de questões similares a recomendar."),
      }),
      execute: async (input) => {
        recordTool("findSimilarEnemQuestions");
        return findSimilarEnemQuestions({
          ...input,
          preferGreenZone: true,
        });
      },
    }),
  };
}
