import type { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../errors/AppError";

export interface StoredSubmissionAnswerRecord {
  questionId: string;
  isCorrect: boolean;
}

export interface MissedQuestionSummary {
  questionId: string;
  text: string;
  year: number;
  subject: string;
  topic: string | null;
  difficulty: string | null;
  errorCount: number;
  totalCount: number;
  errorPercent: number;
}

/**
 * Extrai com segurança de tipos os itens de resposta persistidos em JSON (`TaskSubmission.answers`).
 */
function parseStoredSubmissionAnswers(
  answersJson: Prisma.JsonValue | null | undefined
): StoredSubmissionAnswerRecord[] {
  if (!Array.isArray(answersJson)) {
    return [];
  }

  const parsed: StoredSubmissionAnswerRecord[] = [];
  for (const rawItem of answersJson) {
    if (typeof rawItem === "object" && rawItem !== null && !Array.isArray(rawItem)) {
      const qId = rawItem.questionId;
      const isCorrectVal = rawItem.isCorrect;
      if (typeof qId === "string" && qId.length > 0) {
        parsed.push({
          questionId: qId,
          isCorrect: Boolean(isCorrectVal),
        });
      }
    }
  }
  return parsed;
}

/**
 * Extrai apenas respostas que possuem `isCorrect` explicitamente booleano (usado em analytics de turma).
 */
function parseStrictBooleanSubmissionAnswers(
  answersJson: Prisma.JsonValue | null | undefined
): StoredSubmissionAnswerRecord[] {
  if (!Array.isArray(answersJson)) {
    return [];
  }

  const parsed: StoredSubmissionAnswerRecord[] = [];
  for (const rawItem of answersJson) {
    if (typeof rawItem === "object" && rawItem !== null && !Array.isArray(rawItem)) {
      const qId = rawItem.questionId;
      const isCorrectVal = rawItem.isCorrect;
      if (typeof qId === "string" && qId.length > 0 && typeof isCorrectVal === "boolean") {
        parsed.push({
          questionId: qId,
          isCorrect: isCorrectVal,
        });
      }
    }
  }
  return parsed;
}

export class ClassroomTrackingService {
  /**
   * Retorna os dados consolidados do painel do professor (exercícios entregues, métricas e materiais).
   */
  async getTeacherTracking(teacherId?: string, classroomId?: string) {
    const whereClassroom: Prisma.ClassroomWhereInput | undefined = classroomId
      ? { id: classroomId }
      : teacherId
      ? { teacherId }
      : undefined;

    const classrooms = await prisma.classroom.findMany({
      where: whereClassroom,
      include: {
        students: { select: { id: true, name: true, xp: true } },
        tasks: true,
      },
    });

    const classroomIds = classrooms.map((c) => c.id);
    const classCodes = classrooms.map((c) => c.code);

    const tasks = await prisma.task.findMany({
      where: {
        OR: [
          { classroomId: { in: classroomIds } },
          { classId: { in: classCodes } },
          ...(classroomId ? [{ classId: classroomId }] : []),
        ],
      },
      include: {
        classroom: {
          include: {
            students: { select: { id: true, name: true, xp: true } },
          },
        },
        subject: {
          select: { id: true, name: true, slug: true, icon: true },
        },
        topicRef: {
          select: { id: true, name: true, slug: true },
        },
        submissions: true,
      },
      orderBy: { createdAt: "desc" },
    });

    const assignments = await Promise.all(
      tasks.map(async (t) => {
        const studentsInClass = t.classroom?.students || [];
        const totalStudents = studentsInClass.length;

        const directSubmissionsMap = new Map(
          (t.submissions || []).map((sub) => [sub.studentId, sub])
        );

        const attempts =
          t.questionIds.length > 0
            ? await prisma.questionAttempt.findMany({
                where: {
                  taskId: t.id,
                  questionId: { in: t.questionIds },
                  userId: { in: studentsInClass.map((s) => s.id) },
                },
                select: {
                  userId: true,
                  questionId: true,
                  isCorrect: true,
                  timeSpentMs: true,
                  createdAt: true,
                },
              })
            : [];

        const submissions = studentsInClass.map((s) => {
          const directSub = directSubmissionsMap.get(s.id);
          if (directSub) {
            const mins = directSub.timeSpentMs
              ? Math.max(Math.round(directSub.timeSpentMs / 60000), 1)
              : 15;
            return {
              studentId: s.id,
              studentName: s.name,
              submittedAt: new Date(directSub.submittedAt).toLocaleDateString(
                "pt-BR"
              ),
              status: "CORRIGIDO" as const,
              score: directSub.score,
              correctCount: directSub.correctCount,
              totalQuestions: directSub.totalQuestions,
              accuracyPercent: directSub.accuracyPercent,
              timeSpent: `${mins} min`,
            };
          }

          const studentAttempts = attempts.filter((a) => a.userId === s.id);
          const hasSubmitted = studentAttempts.length > 0;
          const studentCorrect = studentAttempts.filter((a) => a.isCorrect).length;
          const lastAttempt = studentAttempts[studentAttempts.length - 1];

          return {
            studentId: s.id,
            studentName: s.name,
            submittedAt: lastAttempt
              ? new Date(lastAttempt.createdAt).toLocaleDateString("pt-BR")
              : "Pendente",
            status: hasSubmitted ? ("CORRIGIDO" as const) : ("PENDENTE" as const),
            score: hasSubmitted ? studentCorrect : undefined,
            timeSpent: hasSubmitted ? "18 min" : "0 min",
          };
        });

        const completedSubmissions = submissions.filter(
          (sub) => sub.status === "CORRIGIDO"
        );
        const submittedCount = completedSubmissions.length;
        const gradedCount = submittedCount;
        const averageScore =
          completedSubmissions.length > 0
            ? Number(
                (
                  completedSubmissions.reduce(
                    (acc, curr) => acc + (curr.score ?? 0),
                    0
                  ) / completedSubmissions.length
                ).toFixed(1)
              )
            : 0;

        const questionStatsMap = new Map<
          string,
          { errorCount: number; totalCount: number }
        >();

        for (const sub of t.submissions || []) {
          const parsedAnswers = parseStoredSubmissionAnswers(sub.answers);
          for (const ans of parsedAnswers) {
            const stat = questionStatsMap.get(ans.questionId) || {
              errorCount: 0,
              totalCount: 0,
            };
            stat.totalCount += 1;
            if (!ans.isCorrect) stat.errorCount += 1;
            questionStatsMap.set(ans.questionId, stat);
          }
        }

        for (const att of attempts) {
          if (att.questionId) {
            const stat = questionStatsMap.get(att.questionId) || {
              errorCount: 0,
              totalCount: 0,
            };
            stat.totalCount += 1;
            if (!att.isCorrect) stat.errorCount += 1;
            questionStatsMap.set(att.questionId, stat);
          }
        }

        const sortedMissedIds = Array.from(questionStatsMap.entries())
          .filter(([_, stat]) => stat.errorCount > 0)
          .sort(
            (a, b) =>
              b[1].errorCount / Math.max(b[1].totalCount, 1) -
              a[1].errorCount / Math.max(a[1].totalCount, 1)
          )
          .slice(0, 5)
          .map(([qId]) => qId);

        const missedQuestionRecords =
          sortedMissedIds.length > 0
            ? await prisma.question.findMany({
                where: { id: { in: sortedMissedIds } },
                select: {
                  id: true,
                  text: true,
                  year: true,
                  subject: true,
                  topic: true,
                  difficulty: true,
                },
              })
            : [];

        const missedMap = new Map(
          missedQuestionRecords.map((q) => [q.id, q])
        );

        const mostMissedQuestions: MissedQuestionSummary[] = sortedMissedIds
          .map((qId): MissedQuestionSummary | null => {
            const q = missedMap.get(qId);
            const stat = questionStatsMap.get(qId);
            if (!q || !stat) return null;
            const errorPercent = Number(
              ((stat.errorCount / Math.max(stat.totalCount, 1)) * 100).toFixed(1)
            );
            return {
              questionId: q.id,
              text: q.text,
              year: q.year,
              subject: q.subject,
              topic: q.topic,
              difficulty: q.difficulty,
              errorCount: stat.errorCount,
              totalCount: stat.totalCount,
              errorPercent,
            };
          })
          .filter((item): item is MissedQuestionSummary => item !== null);

        return {
          id: t.id,
          classId: t.classroomId || t.classId,
          creationMode: t.creationMode,
          subject:
            t.subject?.name ||
            t.topic.split(":")[0]?.trim() ||
            t.classroom?.name ||
            "Geral",
          topic: t.topicRef?.name || t.topic,
          title: t.title || t.topic,
          dueDate: t.dueDate
            ? new Date(t.dueDate).toLocaleDateString("pt-BR")
            : "Em 7 dias",
          totalStudents,
          submittedCount,
          gradedCount,
          averageScore,
          color: "#58CC02",
          icon: t.subject?.icon || "atom",
          instructions: t.description || "Resolver questões de reforço",
          comments: [],
          submissions,
          mostMissedQuestions,
        };
      })
    );

    const lessons = await prisma.lesson.findMany({
      where:
        classroomIds.length > 0
          ? {
              OR: [
                { classroomId: { in: classroomIds } },
                { classroomId: null },
              ],
            }
          : undefined,
      take: 16,
      include: { subject: true, topic: true },
      orderBy: { createdAt: "desc" },
    });

    const materials = lessons.map((l) => {
      const uiType: "pdf" | "video" | "link" | "tip" | "article" =
        l.type === "VIDEO" || (l.videos && l.videos.length > 0)
          ? "video"
          : l.type === "PDF"
          ? "pdf"
          : l.type === "TIP"
          ? "tip"
          : l.type === "EXTERNAL_LINK"
          ? "link"
          : "article";

      return {
        id: l.id,
        classId: l.classroomId || classroomId,
        subjectId: l.subjectId,
        topicId: l.topicId,
        subject: l.subject?.name || "Geral",
        topic: l.topic?.name || l.title,
        title: l.title,
        materialType: l.type,
        type: uiType,
        dateAdded: new Date(l.createdAt).toLocaleDateString("pt-BR"),
        viewsCount: 24,
        downloadsCount: 12,
        color: "#1CB0F6",
        icon: l.subject?.icon || "book-open",
        description: (l.description || l.content || "").slice(0, 150),
        content: l.content,
        fileUrl: l.fileUrl || undefined,
        youtubeUrl:
          l.youtubeUrl ||
          (l.videos && l.videos.length > 0 ? l.videos[0] : undefined),
        url:
          l.fileUrl ||
          l.youtubeUrl ||
          (l.videos && l.videos.length > 0 ? l.videos[0] : undefined),
        comments: [],
      };
    });

    return {
      assignments,
      materials,
    };
  }

  /**
   * Retorna a análise detalhada da turma específica (GET /classrooms/:id/analytics)
   * 1. Top 5 matérias/assuntos (subject) com maior índice de erro na turma.
   * 2. Lista de alunos da turma com progresso em trilha, streak atual e taxa de conclusão de tarefas.
   * 3. Alunos em risco (sem atividade recente ou com queda brusca de desempenho).
   */
  async getClassroomAnalytics(classroomId: string) {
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
            trailProgresses: {
              select: {
                progressPercent: true,
                status: true,
                trail: { select: { id: true, title: true, area: true } },
              },
            },
          },
        },
        tasks: {
          select: {
            id: true,
            title: true,
            topic: true,
            total: true,
            dueDate: true,
            subject: {
              select: { name: true },
            },
            submissions: {
              select: {
                studentId: true,
                score: true,
                accuracyPercent: true,
                status: true,
                submittedAt: true,
                answers: true,
              },
            },
          },
        },
      },
    });

    if (!classroom) {
      throw new AppError("Turma não encontrada.", 404);
    }

    const totalTasks = classroom.tasks.length;
    const studentIds = classroom.students.map((s) => s.id);
    const classroomTaskIds = classroom.tasks.map((t) => t.id);
    const taskMap = new Map(classroom.tasks.map((t) => [t.id, t]));

    let topErrorSubjects: Array<{
      subject: string;
      topic?: string;
      errorCount: number;
      totalAttempts: number;
      errorPercent: number;
    }> = [];

    if (classroomTaskIds.length > 0 && studentIds.length > 0) {
      const taskAttempts = await prisma.questionAttempt.findMany({
        where: {
          taskId: { in: classroomTaskIds },
          userId: { in: studentIds },
        },
        include: {
          question: {
            select: { id: true, subject: true, topic: true, area: true },
          },
        },
        take: 5000,
      });

      const subjectStats = new Map<
        string,
        { total: number; errors: number; topic?: string }
      >();

      for (const att of taskAttempts) {
        const task = att.taskId ? taskMap.get(att.taskId) : null;
        const topic = att.question?.topic || task?.topic;
        const subjectName =
          att.question?.subject || task?.subject?.name || att.question?.area;

        let key = "Geral";
        if (topic && subjectName && topic !== subjectName) {
          key = `${subjectName} - ${topic}`;
        } else if (topic) {
          key = topic;
        } else if (subjectName) {
          key = subjectName;
        }

        const current = subjectStats.get(key) || {
          total: 0,
          errors: 0,
          topic: topic || undefined,
        };
        current.total++;
        if (!att.isCorrect) {
          current.errors++;
        }
        subjectStats.set(key, current);
      }

      const questionIdSet = new Set<string>();
      const submissionAnswers: Array<{
        taskId: string;
        questionId: string;
        isCorrect: boolean;
      }> = [];

      for (const t of classroom.tasks) {
        for (const sub of t.submissions) {
          if (!studentIds.includes(sub.studentId)) continue;
          const items = parseStrictBooleanSubmissionAnswers(sub.answers);
          for (const item of items) {
            submissionAnswers.push({
              taskId: t.id,
              questionId: item.questionId,
              isCorrect: item.isCorrect,
            });
            questionIdSet.add(item.questionId);
          }
        }
      }

      if (submissionAnswers.length > 0 && taskAttempts.length === 0) {
        const questions = await prisma.question.findMany({
          where: { id: { in: Array.from(questionIdSet) } },
          select: { id: true, subject: true, topic: true, area: true },
        });
        const qMap = new Map(questions.map((q) => [q.id, q]));

        for (const ans of submissionAnswers) {
          const q = qMap.get(ans.questionId);
          const task = ans.taskId ? taskMap.get(ans.taskId) : null;
          const topic = q?.topic || task?.topic;
          const subjectName =
            q?.subject || task?.subject?.name || q?.area;

          let key = "Geral";
          if (topic && subjectName && topic !== subjectName) {
            key = `${subjectName} - ${topic}`;
          } else if (topic) {
            key = topic;
          } else if (subjectName) {
            key = subjectName;
          }

          const current = subjectStats.get(key) || {
            total: 0,
            errors: 0,
            topic: topic || undefined,
          };
          current.total++;
          if (!ans.isCorrect) {
            current.errors++;
          }
          subjectStats.set(key, current);
        }
      }

      topErrorSubjects = Array.from(subjectStats.entries())
        .map(([subject, stats]) => ({
          subject,
          topic: stats.topic,
          errorCount: stats.errors,
          totalAttempts: stats.total,
          errorPercent:
            stats.total > 0
              ? Number(((stats.errors / stats.total) * 100).toFixed(1))
              : 0,
        }))
        .filter((item) => item.totalAttempts >= 1)
        .sort((a, b) => b.errorPercent - a.errorPercent)
        .slice(0, 5);
    }

    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const studentsAnalysis = classroom.students.map((student) => {
      const studentSubmissions = classroom.tasks
        .map((t) => t.submissions.find((sub) => sub.studentId === student.id))
        .filter((sub): sub is NonNullable<typeof sub> => Boolean(sub));

      const submittedCount = studentSubmissions.length;
      const taskCompletionRate =
        totalTasks > 0
          ? Number(((submittedCount / totalTasks) * 100).toFixed(1))
          : 100;

      const totalAccuracy = studentSubmissions.reduce(
        (acc, sub) => acc + (sub.accuracyPercent || 0),
        0
      );
      const averageAccuracy =
        submittedCount > 0
          ? Number((totalAccuracy / submittedCount).toFixed(1))
          : 0;

      const trailProgresses = student.trailProgresses || [];
      const averageTrailProgress =
        trailProgresses.length > 0
          ? Number(
              (
                trailProgresses.reduce((acc, p) => acc + p.progressPercent, 0) /
                trailProgresses.length
              ).toFixed(1)
            )
          : 0;

      const riskFactors: string[] = [];
      let isAtRisk = false;

      const hasRecentActivity =
        student.lastStudyDate && new Date(student.lastStudyDate) >= sevenDaysAgo;

      if (!hasRecentActivity) {
        isAtRisk = true;
        riskFactors.push("Sem atividade de estudos registrada nos últimos 7 dias.");
      }

      if (totalTasks >= 2 && taskCompletionRate < 50) {
        isAtRisk = true;
        riskFactors.push(
          `Baixa taxa de entrega de tarefas (${taskCompletionRate}% entregue).`
        );
      }

      if (submittedCount >= 2 && averageAccuracy < 50) {
        isAtRisk = true;
        riskFactors.push(
          `Desempenho crítico com média de acertos de ${averageAccuracy}%.`
        );
      }

      const riskLevel: "HIGH" | "MEDIUM" | "LOW" =
        riskFactors.length >= 2 ? "HIGH" : isAtRisk ? "MEDIUM" : "LOW";

      return {
        id: student.id,
        name: student.name,
        email: student.email,
        xp: student.xp,
        currentStreak: student.currentStreak,
        longestStreak: student.longestStreak,
        lastStudyDate: student.lastStudyDate,
        taskCompletionRate,
        submittedTasksCount: submittedCount,
        totalClassroomTasks: totalTasks,
        averageAccuracy,
        averageTrailProgress,
        trailsCount: trailProgresses.length,
        isAtRisk,
        riskFactors,
        riskLevel,
      };
    });

    const atRiskStudents = studentsAnalysis.filter((s) => s.isAtRisk);

    return {
      classroom: {
        id: classroom.id,
        name: classroom.name,
        code: classroom.code,
        teacher: classroom.teacher,
        studentsCount: classroom.students.length,
        tasksCount: totalTasks,
      },
      topErrorSubjects,
      students: studentsAnalysis,
      atRiskStudents,
    };
  }
}

export const classroomTrackingService = new ClassroomTrackingService();
