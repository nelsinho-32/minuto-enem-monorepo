import { Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../errors/AppError";
import { triService } from "../tri.service";
import { spacedRepetitionService } from "../spaced-repetition.service";
import { streakService } from "../streak.service";
import { realtimeNotificationService } from "../realtime-notification.service";
import { taskEssayService } from "./task-essay.service";

export interface SubmitTaskAnswerItem {
  questionId: string;
  selectedAnswer?: number;
  answer?: number;
  selectedOption?: number;
  optionIndex?: number;
  timeSpentMs?: number;
}

export interface SubmitTaskInput {
  userId?: string;
  studentId?: string;
  answers?: SubmitTaskAnswerItem[] | Record<string, number>;
  score?: number;
  correctCount?: number;
  totalQuestions?: number;
  timeSpentMs?: number;
}

export interface GradedTaskAnswerItem {
  questionId: string;
  selectedAnswer: number;
  correctAnswer: number;
  isCorrect: boolean;
  timeSpentMs: number | null;
  explanation: string | null;
}

export interface RemindPendingStudentsParams {
  taskId: string;
  requesterId: string;
  role: Role;
  schoolId?: string | null;
}

type Sm2ReviewSnapshot = NonNullable<
  Awaited<ReturnType<typeof spacedRepetitionService.reviewCard>>
>["sm2"];

export class TaskSubmissionService {
  /**
   * POST /tasks/:taskId/submit
   * Conclui uma tarefa da turma pelo aluno:
   * 1. Corrige e persiste as respostas das questões (`QuestionAttempt`)
   * 2. Salva a nota e o status de conclusão na tarefa (`TaskSubmission`) para o painel do professor
   * 3. Dispara simultaneamente a atualização do histórico geral do aluno:
   *    - Repetição Espaçada SM-2 (`FlashcardReview`)
   *    - Proficiência e Nota Estimada TRI (`TriService`)
   *    - Ofensiva Diária (`StreakService`)
   */
  async submitTask(taskId: string, input: SubmitTaskInput) {
    if (!taskId?.trim()) {
      throw new AppError("O identificador da tarefa (taskId) é obrigatório.", 400);
    }

    const studentId = (input.userId || "").trim();
    if (!studentId) {
      throw new AppError(
        "O identificador do aluno autenticado é obrigatório para entregar a tarefa.",
        401
      );
    }

    const [task, student] = await Promise.all([
      prisma.task.findUnique({
        where: { id: taskId.trim() },
        include: {
          classroom: {
            select: { id: true, name: true, code: true, teacherId: true },
          },
          subject: {
            select: { id: true, name: true, slug: true },
          },
          topicRef: {
            select: { id: true, name: true, slug: true },
          },
        },
      }),
      prisma.user.findUnique({
        where: { id: studentId },
        include: {
          enrolledClassrooms: {
            select: { id: true, code: true },
          },
        },
      }),
    ]);

    if (!task) {
      throw new AppError("Tarefa não encontrada.", 404);
    }

    if (!student) {
      throw new AppError("Aluno não encontrado.", 404);
    }

    if (student.role !== Role.STUDENT) {
      throw new AppError(
        "Apenas contas de estudantes (STUDENT) podem entregar tarefas.",
        403
      );
    }

    if (student.isActive === false) {
      throw new AppError("Conta desativada pela direção escolar.", 403);
    }

    // Valida vínculo obrigatório do aluno com a turma da tarefa
    const enrolledIds = new Set(student.enrolledClassrooms.map((c) => c.id));
    const enrolledCodes = new Set(
      student.enrolledClassrooms.map((c) => c.code.toUpperCase())
    );

    if (task.classroomId) {
      if (!enrolledIds.has(task.classroomId)) {
        throw new AppError(
          "Você não está matriculado na turma desta tarefa.",
          403
        );
      }
    } else if (task.classId && task.classId.trim()) {
      const cleanClassRef = task.classId.trim();
      const matchesRoom =
        enrolledIds.has(cleanClassRef) ||
        enrolledCodes.has(cleanClassRef.toUpperCase());
      if (!matchesRoom) {
        throw new AppError(
          "Você não está matriculado na turma desta tarefa.",
          403
        );
      }
    } else {
      throw new AppError(
        "Tarefas sem turma vinculada não aceitam entrega direta.",
        403
      );
    }

    // Idempotência: se a tarefa já foi entregue e corrigida, retorna o resultado existente sem duplicar XP, histórico ou submissões
    const existingSubmission = await prisma.taskSubmission.findUnique({
      where: {
        taskId_studentId: {
          taskId: task.id,
          studentId: student.id,
        },
      },
      include: {
        student: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    if (existingSubmission && existingSubmission.status === "CORRIGIDO") {
      return {
        message: "Tarefa já entregue anteriormente.",
        idempotent: true,
        submission: existingSubmission,
        score: existingSubmission.score,
        correctCount: existingSubmission.correctCount,
        totalQuestions: existingSubmission.totalQuestions,
        accuracyPercent: existingSubmission.accuracyPercent,
        xpEarned: 0,
        answers: Array.isArray(existingSubmission.answers)
          ? existingSubmission.answers
          : [],
        task: {
          id: task.id,
          title: task.title,
          topic: task.topic,
          creationMode: task.creationMode,
          classroomId: task.classroomId,
          classId: task.classId,
          status: "COMPLETED",
        },
        tri: null,
        sm2: [],
        streak: null,
        user: {
          id: student.id,
          name: student.name,
          email: student.email,
          role: student.role,
          xp: student.xp,
          currentStreak: student.currentStreak,
          longestStreak: student.longestStreak,
          iceFreezes: student.iceFreezes,
          lastStudyDate: student.lastStudyDate,
        },
      };
    }

    if (!task.questionIds || task.questionIds.length === 0) {
      throw new AppError(
        "Esta tarefa não possui questões objetivas configuradas para entrega.",
        400
      );
    }

    const taskQuestions = await prisma.question.findMany({
      where: { id: { in: task.questionIds } },
    });

    const questionMap = new Map(taskQuestions.map((q) => [q.id, q]));

    const seenQuestionIds = new Set<string>();
    const normalizedAnswers: Array<{
      questionId: string;
      selectedAnswer: number;
      timeSpentMs?: number;
    }> = [];

    if (Array.isArray(input.answers)) {
      for (const item of input.answers) {
        if (!item || !item.questionId) continue;
        const qId = String(item.questionId).trim();
        if (!questionMap.has(qId)) {
          throw new AppError(
            `A questão ${qId} não pertence a esta tarefa.`,
            400
          );
        }
        if (seenQuestionIds.has(qId)) continue;
        seenQuestionIds.add(qId);

        const rawChoice =
          item.selectedAnswer ??
          item.answer ??
          item.selectedOption ??
          item.optionIndex;
        if (
          rawChoice !== undefined &&
          rawChoice !== null &&
          !Number.isNaN(Number(rawChoice))
        ) {
          normalizedAnswers.push({
            questionId: qId,
            selectedAnswer: Number(rawChoice),
            timeSpentMs: item.timeSpentMs ? Number(item.timeSpentMs) : undefined,
          });
        }
      }
    } else if (input.answers && typeof input.answers === "object") {
      for (const [rawQId, choice] of Object.entries(input.answers)) {
        const qId = rawQId.trim();
        if (!questionMap.has(qId)) {
          throw new AppError(
            `A questão ${qId} não pertence a esta tarefa.`,
            400
          );
        }
        if (seenQuestionIds.has(qId)) continue;
        seenQuestionIds.add(qId);

        if (
          choice !== undefined &&
          choice !== null &&
          !Number.isNaN(Number(choice))
        ) {
          normalizedAnswers.push({
            questionId: qId,
            selectedAnswer: Number(choice),
          });
        }
      }
    }

    const gradedAnswers: GradedTaskAnswerItem[] = [];
    const sm2Updates: Sm2ReviewSnapshot[] = [];

    for (const ans of normalizedAnswers) {
      const targetQuestion = questionMap.get(ans.questionId);
      if (!targetQuestion) continue;

      const isCorrect = targetQuestion.correctAnswer === ans.selectedAnswer;
      const xpForQuestion = isCorrect ? 10 : 0;
      const perQuestionTimeMs =
        ans.timeSpentMs ??
        (input.timeSpentMs
          ? Math.round(
              Number(input.timeSpentMs) / Math.max(normalizedAnswers.length, 1)
            )
          : null);

      await prisma.$transaction(async (tx) => {
        await tx.questionAttempt.create({
          data: {
            userId: student.id,
            questionId: targetQuestion.id,
            selectedAnswer: ans.selectedAnswer,
            isCorrect,
            timeSpentMs: perQuestionTimeMs,
            xpEarned: xpForQuestion,
            source: "TASK",
            taskId: task.id,
          },
        });

        const totalAttempts = await tx.questionAttempt.count({
          where: { questionId: targetQuestion.id },
        });
        const wrongAttempts = await tx.questionAttempt.count({
          where: { questionId: targetQuestion.id, isCorrect: false },
        });

        const empiricalErrorRate = Number(
          ((wrongAttempts / Math.max(totalAttempts, 1)) * 100).toFixed(2)
        );
        const priorRate = targetQuestion.errorRate ?? 50.0;
        const smoothedErrorRate = Number(
          (
            (priorRate * 5 + empiricalErrorRate * totalAttempts) /
            (5 + totalAttempts)
          ).toFixed(2)
        );
        const newDifficultyTier =
          smoothedErrorRate < 45
            ? "EASY"
            : smoothedErrorRate > 70
            ? "HARD"
            : "MEDIUM";

        await tx.question.update({
          where: { id: targetQuestion.id },
          data: {
            errorRate: smoothedErrorRate,
            difficulty: newDifficultyTier,
          },
        });
      });

      const sm2 = await spacedRepetitionService
        .reviewCard({
          userId: student.id,
          questionId: targetQuestion.id,
          isCorrect,
          grade: isCorrect ? 4 : 1,
        })
        .catch(() => null);

      if (sm2?.sm2) {
        sm2Updates.push(sm2.sm2);
      }

      gradedAnswers.push({
        questionId: targetQuestion.id,
        selectedAnswer: ans.selectedAnswer,
        correctAnswer: targetQuestion.correctAnswer,
        isCorrect,
        timeSpentMs: perQuestionTimeMs,
        explanation: targetQuestion.explanation,
      });
    }

    // Cálculo 100% no servidor: ignora completamente `score`, `correctCount` e `totalQuestions` enviados pelo cliente
    const totalQuestions = Math.max(task.questionIds.length, 1);
    const correctCount = gradedAnswers.filter((a) => a.isCorrect).length;
    const accuracyPercent = Number(
      Math.min((correctCount / totalQuestions) * 100, 100).toFixed(1)
    );
    const computedScore = Number(
      ((correctCount / totalQuestions) * 10).toFixed(1)
    );
    const totalXpForSubmission = correctCount * 10 + 20;

    const xpDelta = existingSubmission
      ? Math.max(totalXpForSubmission - existingSubmission.xpEarned, 0)
      : totalXpForSubmission;

    const totalTimeSpentMs =
      input.timeSpentMs !== undefined
        ? Number(input.timeSpentMs)
        : gradedAnswers.reduce((acc, curr) => acc + (curr.timeSpentMs || 0), 0) ||
          null;

    const serializedAnswers = gradedAnswers.map((item) => ({
      questionId: item.questionId,
      selectedAnswer: item.selectedAnswer,
      correctAnswer: item.correctAnswer,
      isCorrect: item.isCorrect,
      timeSpentMs: item.timeSpentMs,
      explanation: item.explanation,
    }));

    const submission = await prisma.taskSubmission.upsert({
      where: {
        taskId_studentId: {
          taskId: task.id,
          studentId: student.id,
        },
      },
      create: {
        taskId: task.id,
        studentId: student.id,
        score: computedScore,
        correctCount,
        totalQuestions,
        accuracyPercent,
        timeSpentMs: totalTimeSpentMs,
        status: "CORRIGIDO",
        answers: serializedAnswers,
        xpEarned: totalXpForSubmission,
        submittedAt: new Date(),
      },
      update: {
        score: computedScore,
        correctCount,
        totalQuestions,
        accuracyPercent,
        timeSpentMs: totalTimeSpentMs,
        status: "CORRIGIDO",
        answers: serializedAnswers,
        xpEarned: Math.max(
          totalXpForSubmission,
          existingSubmission?.xpEarned || 0
        ),
        submittedAt: new Date(),
      },
      include: {
        student: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    if (xpDelta > 0) {
      await prisma.user
        .update({
          where: { id: student.id },
          data: { xp: { increment: xpDelta } },
        })
        .catch(() => null);
    }

    const [streakResult, triProficiency] = await Promise.all([
      streakService
        .registerActivity(student.id, "TASK")
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          console.warn("[Task Submit Streak Error]:", message);
          return null;
        }),
      triService
        .calculateStudentProficiency(student.id)
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          console.warn("[Task Submit TRI Error]:", message);
          return null;
        }),
    ]);

    const refreshedUser = await prisma.user.findUnique({
      where: { id: student.id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        xp: true,
        currentStreak: true,
        longestStreak: true,
        iceFreezes: true,
        lastStudyDate: true,
      },
    });

    return {
      message: "Tarefa concluída e entregue com sucesso!",
      submission,
      score: submission.score,
      correctCount: submission.correctCount,
      totalQuestions: submission.totalQuestions,
      accuracyPercent: submission.accuracyPercent,
      xpEarned: xpDelta,
      answers: gradedAnswers,
      task: {
        id: task.id,
        title: task.title,
        topic: task.topic,
        creationMode: task.creationMode,
        classroomId: task.classroomId,
        classId: task.classId,
        status: "COMPLETED",
      },
      tri: triProficiency,
      sm2: sm2Updates,
      streak: streakResult,
      user: refreshedUser,
    };
  }

  /**
   * Notifica em 1 clique apenas os alunos da turma que ainda não entregaram esta tarefa.
   */
  async remindPendingStudents(params: RemindPendingStudentsParams) {
    const task = await prisma.task.findUnique({
      where: { id: params.taskId },
      include: {
        classroom: {
          select: {
            id: true,
            name: true,
            teacherId: true,
            schoolId: true,
            students: { select: { id: true, name: true } },
          },
        },
        submissions: { select: { studentId: true } },
        essaySubmissions: { select: { studentId: true } },
      },
    });

    if (!task || !task.classroom) {
      throw new AppError("Tarefa ou turma não encontrada.", 404);
    }

    const canRemind =
      params.role === Role.ADMIN ||
      task.classroom.teacherId === params.requesterId ||
      (params.role === Role.SCHOOL &&
        task.classroom.schoolId === params.schoolId);

    if (!canRemind) {
      throw new AppError(
        "Apenas o professor da turma ou a direção podem enviar lembretes.",
        403
      );
    }

    const submittedIds = taskEssayService.collectDeliveredStudentIds({
      objectiveSubmissions: task.submissions,
      essaySubmissions: task.essaySubmissions,
    });

    const pendingStudents = task.classroom.students.filter(
      (st) => !submittedIds.has(st.id)
    );

    if (pendingStudents.length === 0) {
      return {
        notifiedCount: 0,
        message: "Todos os alunos já entregaram esta atividade!",
      };
    }

    await realtimeNotificationService.notifyUsers(
      pendingStudents.map((s) => s.id),
      {
        type: "NEW_TASK",
        title: `Lembrete de entrega — ${task.classroom.name}`,
        body: `A atividade "${task.title || task.topic}" ainda está pendente. Acesse a turma para entregar!`,
        route: `/classes/${task.classroom.id}`,
      }
    );

    return {
      notifiedCount: pendingStudents.length,
      pendingNames: pendingStudents.map((s) => s.name),
    };
  }
}

export const taskSubmissionService = new TaskSubmissionService();
