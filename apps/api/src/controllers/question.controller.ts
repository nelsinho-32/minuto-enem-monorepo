import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { questionService } from "../services/question.service";
import { findSimilarEnemQuestions } from "../ai/embeddings.service";
import { AppError } from "../errors/AppError";
import {
  requireAuthenticatedUserId,
  resolveAuthenticatedUserId,
  resolveScopedTargetUserId,
} from "../utils/request-identity";
import {
  parsePaginationParams,
  setPaginationAndCacheHeaders,
} from "../utils/pagination";

export class QuestionController {
  /**
   * GET /questions ou GET /api/questions
   */
  async list(req: Request, res: Response): Promise<Response> {
    try {
      const { subject, area, topicId, difficulty, limit } = req.query;
      const questions = await questionService.listQuestions(
        subject as string | undefined,
        area as string | undefined,
        topicId as string | undefined,
        difficulty as string | undefined,
        limit ? Number(limit) : undefined
      );

      return res.status(200).json(questions);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * GET /questions/by-topic/:topicId ou GET /api/questions/by-topic/:topicId
   * Busca questões filtradas exatamente pelo tópico/conteúdo estudado pelo aluno.
   */
  async getByTopic(req: Request, res: Response): Promise<Response> {
    try {
      const topicId = (req.params.topicId || req.query.topicId) as string;
      const limit = req.query.limit ? Number(req.query.limit) : undefined;
      const difficulty = req.query.difficulty as string | undefined;

      const questions = await questionService.getQuestionsByTopic(topicId, {
        limit,
        difficulty,
      });

      return res.status(200).json(questions);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * GET /subjects/:id/contents ou GET /api/subjects/:id/contents
   * Retorna os tópicos da matéria, as aulas do sistema, os materiais extras da turma
   * do aluno daquela matéria e a contagem exata de questões disponíveis para cada tópico.
   */
  async getSubjectContents(req: Request, res: Response): Promise<Response> {
    try {
      const subjectId = req.params.id as string;
      const classroomId = (req.query.classroomId || req.query.classId) as
        | string
        | undefined;

      const userId = resolveAuthenticatedUserId(req);

      const contents = await questionService.getSubjectContents(
        subjectId,
        userId,
        classroomId
      );

      return res.status(200).json(contents);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * GET /questions/:id
   */
  async getById(req: Request, res: Response): Promise<Response> {
    try {
      const question = await questionService.getQuestionById(
        req.params.id as string
      );
      return res.status(200).json(question);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * GET /questions/:id/similar
   * Recomenda questões oficiais do ENEM semanticamente similares via embeddings (text-embedding-004 / cosseno L2).
   */
  async getSimilarQuestions(req: Request, res: Response): Promise<Response> {
    try {
      const questionId = String(req.params.id || "").trim();
      const subject = (req.query.subject as string | undefined)?.trim();
      const topic = (req.query.topic as string | undefined)?.trim();
      const queryText = (req.query.q as string | undefined)?.trim();
      const limit = req.query.limit ? Number(req.query.limit) : 3;

      const result = await findSimilarEnemQuestions({
        questionId,
        subject,
        topic,
        queryText,
        limit,
        preferGreenZone: true,
      });

      return res.status(200).json(result);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * POST /questions/answer
   * Processa a resposta do aluno com recálculo de TRI, SM-2, Ofensiva e persistência no banco.
   */
  async answer(req: Request, res: Response): Promise<Response> {
    try {
      const userId = requireAuthenticatedUserId(req);

      const questionId = req.body?.questionId || req.body?.id;
      const selectedAnswer =
        req.body?.selectedAnswer ??
        req.body?.answer ??
        req.body?.selectedOption ??
        req.body?.optionIndex;
      const { timeSpentMs, source, idempotencyKey } = req.body || {};

      const result = await questionService.answerQuestion({
        userId: userId as string,
        questionId,
        selectedAnswer,
        timeSpentMs,
        source,
        idempotencyKey,
      });

      return res.status(200).json(result);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * GET /questions/stats ou GET /questions/stats/:userId
   * Retorna total de acertos, erros, TRI acumulada e tópicos com maior taxa de erro do usuário.
   */
  async stats(req: Request, res: Response): Promise<Response> {
    try {
      const userId = await resolveScopedTargetUserId(
        req,
        req.params.userId as string | undefined
      );

      const stats = await questionService.getUserStats(userId);
      return res.status(200).json(stats);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * GET /stats/errors ou GET /questions/stats/errors
   * Retorna histórico de erros, estatísticas por matéria e questões para revisão
   */
  async errorStats(req: Request, res: Response): Promise<Response> {
    try {
      const userId = await resolveScopedTargetUserId(
        req,
        req.params.userId as string | undefined
      );

      const subjectFilter = req.query.subject as string | undefined;

      const wrongAttempts = await prisma.questionAttempt.findMany({
        where: {
          userId,
          isCorrect: false,
          question: subjectFilter
            ? {
                OR: [
                  { subject: { contains: subjectFilter, mode: "insensitive" } },
                  { area: { contains: subjectFilter, mode: "insensitive" } },
                ],
              }
            : undefined,
        },
        include: {
          question: true,
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      });

      const totalAttempts = await prisma.questionAttempt.count({
        where: { userId },
      });
      const totalErrors = await prisma.questionAttempt.count({
        where: { userId, isCorrect: false },
      });

      const errorRate =
        totalAttempts > 0
          ? Number(((totalErrors / totalAttempts) * 100).toFixed(1))
          : 0;

      const timedWrongAttempts = wrongAttempts.filter(
        (curr: { timeSpentMs?: number | null }) =>
          typeof curr.timeSpentMs === "number" && curr.timeSpentMs > 0
      );
      const avgTimeMs =
        timedWrongAttempts.length > 0
          ? timedWrongAttempts.reduce(
              (acc: number, curr: { timeSpentMs?: number | null }) =>
                acc + (curr.timeSpentMs || 0),
              0
            ) / timedWrongAttempts.length
          : null;

      const averageErrorTime =
        avgTimeMs !== null
          ? (() => {
              const mins = Math.floor(avgTimeMs / 60000);
              const secs = Math.round((avgTimeMs % 60000) / 1000);
              return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
            })()
          : "Tempo não disponível";

      const OPTION_LETTERS = ["A", "B", "C", "D", "E"];

      const questions = wrongAttempts.map((att: any) => {
        const q = att.question;
        const optionsList = Array.isArray(q.options)
          ? (q.options as string[])
          : [];
        const userOptText =
          optionsList[att.selectedAnswer] ||
          `Opção ${OPTION_LETTERS[att.selectedAnswer] || att.selectedAnswer}`;
        const correctOptText =
          optionsList[q.correctAnswer] ||
          `Opção ${OPTION_LETTERS[q.correctAnswer] || q.correctAnswer}`;
        const hasRecordedTime =
          typeof att.timeSpentMs === "number" && att.timeSpentMs > 0;
        const timeSec = hasRecordedTime ? Math.round(att.timeSpentMs / 1000) : null;

        return {
          id: att.id,
          questionId: q.id,
          area: q.area,
          subject: q.subject,
          topic: q.topic || q.subject,
          errorCategory: att.errorRootCause || null,
          errorRootCause: att.errorRootCause || null,
          timeSpent:
            timeSec !== null
              ? `${Math.floor(timeSec / 60)}m ${timeSec % 60}s`
              : "Tempo não disponível",
          timeSeconds: timeSec,
          isFavorite: false,
          text: q.text,
          userOption: `${OPTION_LETTERS[att.selectedAnswer] || "?"}) ${userOptText}`,
          correctOption: `${OPTION_LETTERS[q.correctAnswer] || "?"}) ${correctOptText}`,
          diagnosis:
            q.explanation ||
            "Item com alto índice de distração pedagógica no ENEM.",
        };
      });

      const subjectMeta: Record<string, any> = {};
      const subjectCounts = new Map<
        string,
        { total: number; errors: number; totalTimeMs: number; timedErrors: number }
      >();

      const allUserAttempts = await prisma.questionAttempt.findMany({
        where: { userId },
        include: { question: { select: { subject: true, area: true } } },
      });

      allUserAttempts.forEach((a: any) => {
        const sub = a.question.subject;
        if (!subjectCounts.has(sub)) {
          subjectCounts.set(sub, { total: 0, errors: 0, totalTimeMs: 0, timedErrors: 0 });
        }
        const sEntry = subjectCounts.get(sub)!;
        sEntry.total++;
        if (!a.isCorrect) {
          sEntry.errors++;
          if (typeof a.timeSpentMs === "number" && a.timeSpentMs > 0) {
            sEntry.totalTimeMs += a.timeSpentMs;
            sEntry.timedErrors++;
          }
        }
      });

      subjectCounts.forEach((val, subKey) => {
        const eRate = Number(
          ((val.errors / Math.max(val.total, 1)) * 100).toFixed(1)
        );
        const avgS =
          val.timedErrors > 0
            ? Math.round(val.totalTimeMs / val.timedErrors / 1000)
            : null;
        subjectMeta[subKey] = {
          area: subKey,
          icon: "book",
          color: "#FF4B4B",
          totalAttempted: val.total,
          errorRate: eRate,
          averageTime:
            avgS !== null
              ? `${Math.floor(avgS / 60)}m ${avgS % 60}s`
              : "Tempo não disponível",
        };
      });

      return res.status(200).json({
        generalStats: {
          totalAnswered: totalAttempts,
          totalErrors,
          errorRate,
          averageErrorTime,
        },
        subjectMeta,
        questions,
      });
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * GET /stats/correct ou GET /questions/stats/correct
   * Retorna histórico de acertos do aluno com dados reais da questão
   */
  async correctStats(req: Request, res: Response): Promise<Response> {
    try {
      const userId = await resolveScopedTargetUserId(
        req,
        req.params.userId as string | undefined
      );

      const areaFilter = (req.query.area as string | undefined)?.toLowerCase();

      const correctAttempts = await prisma.questionAttempt.findMany({
        where: {
          userId,
          isCorrect: true,
          question: areaFilter
            ? {
                OR: [
                  { area: { contains: areaFilter, mode: "insensitive" } },
                  { subject: { contains: areaFilter, mode: "insensitive" } },
                ],
              }
            : undefined,
        },
        include: {
          question: true,
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      });

      const OPTION_LETTERS = ["A", "B", "C", "D", "E"];

      const questions = correctAttempts.map((att: any) => {
        const q = att.question;
        const optionsList = Array.isArray(q.options)
          ? (q.options as string[])
          : [];
        const correctOptText =
          optionsList[q.correctAnswer] ||
          `Opção ${OPTION_LETTERS[q.correctAnswer] || q.correctAnswer}`;
        const hasRecordedTime =
          typeof att.timeSpentMs === "number" && att.timeSpentMs > 0;
        const timeSec = hasRecordedTime ? Math.round(att.timeSpentMs / 1000) : null;
        const timeSpent =
          timeSec !== null
            ? (() => {
                const mins = Math.floor(timeSec / 60);
                const secs = timeSec % 60;
                return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
              })()
            : "Tempo não disponível";

        return {
          id: att.id,
          questionId: q.id,
          area: q.area,
          subject: q.subject,
          timeSpent,
          timeSeconds: timeSec,
          isFavorite: false,
          text: q.text,
          correctOption: `${OPTION_LETTERS[q.correctAnswer] || "?"}) ${correctOptText}`,
          explanation:
            q.explanation ||
            "Resolução oficial baseada na matriz de habilidades do ENEM.",
        };
      });

      return res.status(200).json(questions);
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  /**
   * GET /questions/error-notebook
   * Caderno de erros paginado enriquecido com devolutivas em áudio/comentário do professor
   */
  async errorNotebook(req: Request, res: Response): Promise<Response> {
    try {
      const userId = req.user!.id;
      const { page, limit, skip, take } = parsePaginationParams(
        req.query as Record<string, any>,
        30,
        100
      );

      const wrongAttempts = await prisma.questionAttempt.findMany({
        where: { userId, isCorrect: false },
        orderBy: { createdAt: "desc" },
        take: 150,
        include: {
          question: {
            select: {
              id: true,
              subject: true,
              topic: true,
              area: true,
              year: true,
              difficulty: true,
              text: true,
              options: true,
              correctAnswer: true,
              explanation: true,
            },
          },
        },
      });

      const userWithRooms = await prisma.user.findUnique({
        where: { id: userId },
        select: { enrolledClassrooms: { select: { id: true } } },
      });
      const roomIds = (userWithRooms?.enrolledClassrooms || []).map((r) => r.id);

      const uniqueMap = new Map<string, any>();
      for (const att of wrongAttempts) {
        if (!att.question) continue;
        if (!uniqueMap.has(att.questionId)) {
          uniqueMap.set(att.questionId, {
            questionId: att.questionId,
            lastAttemptId: att.id,
            selectedAnswer: att.selectedAnswer,
            lastErrorAt: att.createdAt,
            errorCount: 1,
            question: att.question,
            teacherFeedbacks: [],
          });
        } else {
          uniqueMap.get(att.questionId).errorCount += 1;
        }
      }

      const allItems = Array.from(uniqueMap.values());
      const pagedItems = allItems.slice(skip, skip + take);
      const questionIds = pagedItems.map((i) => i.questionId);

      if (roomIds.length > 0 && questionIds.length > 0) {
        const feedbacks = await prisma.questionFeedback.findMany({
          where: {
            classroomId: { in: roomIds },
            questionId: { in: questionIds },
          },
          include: {
            teacher: { select: { id: true, name: true } },
            classroom: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: "desc" },
        });

        for (const fb of feedbacks) {
          const entry = uniqueMap.get(fb.questionId);
          if (entry) {
            entry.teacherFeedbacks.push({
              id: fb.id,
              commentText: fb.commentText,
              audioUrl: fb.audioUrl,
              createdAt: fb.createdAt,
              teacherName: fb.teacher.name,
              classroomId: fb.classroom.id,
              classroomName: fb.classroom.name,
            });
          }
        }
      }

      setPaginationAndCacheHeaders(res, {
        page,
        limit,
        total: allItems.length,
        maxAgeSeconds: 15,
      });

      return res.json({
        total: allItems.length,
        page,
        limit,
        items: pagedItems,
      });
    } catch (error) {
      return this.handleError(error, res);
    }
  }

  private handleError(error: unknown, res: Response): Response {
    if (error instanceof AppError) {
      return res.status(error.statusCode).json({
        error: error.message,
      });
    }

    console.error("[QuestionController Error]:", error);
    return res.status(500).json({
      error: "Erro interno ao processar requisição de questões.",
    });
  }
}

export const questionController = new QuestionController();
