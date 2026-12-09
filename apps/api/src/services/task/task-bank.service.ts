import type { Prisma, Subject, Topic } from "@prisma/client";
import type { CustomTeacherQuestionInput } from "@minuto-enem/shared";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../errors/AppError";
import { questionService, slugifyText } from "../question.service";

export interface TaskFilterQuestionsParams {
  subject?: string;
  subjectId?: string;
  topic?: string;
  topicId?: string;
  year?: number | string;
  difficulty?: string;
  area?: string;
  search?: string;
  limit?: number | string;
}

export interface PersistedCustomQuestion {
  id: string;
  text: string;
  options: string[];
  correctAnswer: number;
  explanation: string | null;
  difficulty: string | null;
  subject: string;
  topic: string | null;
  subjectId: string | null;
  topicId: string | null;
  year: number;
}

/**
 * Converte rótulos de dificuldade em português ou inglês para o padrão do banco ("EASY" | "MEDIUM" | "HARD").
 */
export function normalizeDifficulty(
  raw?: string | null
): "EASY" | "MEDIUM" | "HARD" | undefined {
  if (!raw) return undefined;
  const clean = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();

  if (clean === "EASY" || clean === "FACIL") return "EASY";
  if (clean === "MEDIUM" || clean === "MEDIO" || clean === "MODERADO")
    return "MEDIUM";
  if (clean === "HARD" || clean === "DIFICIL") return "HARD";
  return undefined;
}

/**
 * Embaralhamento Fisher-Yates para sorteio inteligente e imparcial de questões.
 */
export function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export class TaskBankService {
  /**
   * Filtra questões do banco do ENEM por matéria, ano, assunto/tópico, dificuldade ou busca textual
   * para apoiar o modo de Seleção Manual pelo professor.
   */
  async filterQuestionsForSelection(params: TaskFilterQuestionsParams) {
    const subjectKey = (params.subjectId || params.subject || "").trim();
    const topicKey = (params.topicId || params.topic || "").trim();
    const yearNum =
      params.year !== undefined && params.year !== ""
        ? Number(params.year)
        : undefined;
    const difficulty = normalizeDifficulty(params.difficulty);
    const search = params.search?.trim();
    const takeLimit =
      params.limit && Number(params.limit) > 0
        ? Math.min(Number(params.limit), 100)
        : 50;

    let resolvedSubjectId: string | undefined;
    let resolvedSubjectName: string | undefined;

    if (subjectKey) {
      const subject = await questionService.ensureSubjectSynchronized(subjectKey);
      if (subject) {
        resolvedSubjectId = subject.id;
        resolvedSubjectName = subject.name;
      }
    }

    let resolvedTopicId: string | undefined;
    let resolvedTopicName: string | undefined;

    if (topicKey) {
      const topicRecord = await prisma.topic.findFirst({
        where: {
          OR: [
            { id: topicKey },
            { slug: { equals: topicKey, mode: "insensitive" } },
            { slug: { equals: slugifyText(topicKey), mode: "insensitive" } },
            { name: { contains: topicKey, mode: "insensitive" } },
          ],
          ...(resolvedSubjectId ? { subjectId: resolvedSubjectId } : {}),
        },
      });
      if (topicRecord) {
        resolvedTopicId = topicRecord.id;
        resolvedTopicName = topicRecord.name;
      } else {
        resolvedTopicName = topicKey;
      }
    }

    const whereClause: Prisma.QuestionWhereInput = {
      reviewStatus: "APPROVED",
      isAnnulled: false,
      ...(resolvedSubjectId
        ? {
            OR: [
              { subjectId: resolvedSubjectId },
              ...(resolvedSubjectName
                ? [
                    {
                      subject: {
                        equals: resolvedSubjectName,
                        mode: "insensitive" as const,
                      },
                    },
                  ]
                : []),
            ],
          }
        : subjectKey
        ? { subject: { contains: subjectKey, mode: "insensitive" } }
        : {}),
      ...(resolvedTopicId
        ? { topicId: resolvedTopicId }
        : resolvedTopicName
        ? {
            OR: [
              { topic: { contains: resolvedTopicName, mode: "insensitive" } },
              { text: { contains: resolvedTopicName, mode: "insensitive" } },
            ],
          }
        : {}),
      ...(yearNum && !Number.isNaN(yearNum) ? { year: yearNum } : {}),
      ...(difficulty ? { difficulty } : {}),
      ...(params.area
        ? { area: { contains: params.area.trim(), mode: "insensitive" } }
        : {}),
      ...(search
        ? { text: { contains: search, mode: "insensitive" } }
        : {}),
    };

    return prisma.question.findMany({
      where: whereClause,
      include: {
        subjectRef: {
          select: { id: true, name: true, slug: true, icon: true },
        },
        topicRef: {
          select: { id: true, name: true, slug: true },
        },
      },
      orderBy: [{ year: "desc" }, { createdAt: "desc" }],
      take: takeLimit,
    });
  }

  /**
   * Sorteio Inteligente em 4 camadas para o modo RANDOM_BY_TOPIC:
   * 1. Mesmo tópico + dificuldade solicitada (+ ano se informado)
   * 2. Mesmo tópico em qualquer dificuldade
   * 3. Mesma matéria + dificuldade solicitada
   * 4. Mesma matéria em qualquer dificuldade
   */
  async drawRandomQuestionsByTopic(params: {
    initialQuestionIds: string[];
    requestedCount: number;
    resolvedTopicRecord: Topic | null;
    resolvedSubject: Subject | null;
    normalizedDiff?: string;
    rawYear?: number | string;
  }): Promise<string[]> {
    const targetQuantity = Math.max(
      Math.min(params.requestedCount > 0 ? params.requestedCount : 10, 50),
      1
    );

    const selectedSet = new Set<string>(params.initialQuestionIds);
    const { resolvedTopicRecord, resolvedSubject, normalizedDiff, rawYear } =
      params;

    if (resolvedTopicRecord) {
      const exactTopicPool = await prisma.question.findMany({
        where: {
          topicId: resolvedTopicRecord.id,
          ...(normalizedDiff ? { difficulty: normalizedDiff } : {}),
          ...(rawYear && !Number.isNaN(Number(rawYear))
            ? { year: Number(rawYear) }
            : {}),
        },
        select: { id: true },
      });

      for (const q of shuffleArray(exactTopicPool)) {
        if (selectedSet.size >= targetQuantity) break;
        selectedSet.add(q.id);
      }

      if (selectedSet.size < targetQuantity && normalizedDiff) {
        const anyDiffTopicPool = await prisma.question.findMany({
          where: {
            topicId: resolvedTopicRecord.id,
            id: { notIn: Array.from(selectedSet) },
          },
          select: { id: true },
        });

        for (const q of shuffleArray(anyDiffTopicPool)) {
          if (selectedSet.size >= targetQuantity) break;
          selectedSet.add(q.id);
        }
      }
    }

    if (selectedSet.size < targetQuantity && resolvedSubject) {
      const subjectPool = await prisma.question.findMany({
        where: {
          OR: [
            { subjectId: resolvedSubject.id },
            {
              subject: {
                equals: resolvedSubject.name,
                mode: "insensitive",
              },
            },
          ],
          ...(normalizedDiff ? { difficulty: normalizedDiff } : {}),
          id: { notIn: Array.from(selectedSet) },
        },
        select: { id: true },
      });

      for (const q of shuffleArray(subjectPool)) {
        if (selectedSet.size >= targetQuantity) break;
        selectedSet.add(q.id);
      }
    }

    if (selectedSet.size < targetQuantity && resolvedSubject) {
      const broadSubjectPool = await prisma.question.findMany({
        where: {
          OR: [
            { subjectId: resolvedSubject.id },
            {
              subject: {
                equals: resolvedSubject.name,
                mode: "insensitive",
              },
            },
          ],
          id: { notIn: Array.from(selectedSet) },
        },
        select: { id: true },
      });

      for (const q of shuffleArray(broadSubjectPool)) {
        if (selectedSet.size >= targetQuantity) break;
        selectedSet.add(q.id);
      }
    }

    return Array.from(selectedSet);
  }

  /**
   * Valida e persiste questões autorais do professor (`CUSTOM_TEACHER_QUESTIONS`) na tabela `Question`.
   */
  async persistCustomTeacherQuestions(params: {
    customQuestionsList: CustomTeacherQuestionInput[];
    existingQuestionIds: string[];
    resolvedSubject: Subject | null;
    resolvedTopicRecord: Topic | null;
    resolvedTopicName: string;
    normalizedDiff?: string;
  }): Promise<{
    questionIds: string[];
    persistedCustomQuestions: PersistedCustomQuestion[];
  }> {
    const {
      customQuestionsList,
      existingQuestionIds,
      resolvedSubject,
      resolvedTopicRecord,
      resolvedTopicName,
      normalizedDiff,
    } = params;

    if (customQuestionsList.length === 0 && existingQuestionIds.length === 0) {
      throw new AppError(
        "Para o modo de Questão Autoral (CUSTOM_TEACHER_QUESTIONS), informe ao menos uma questão em customQuestions.",
        400
      );
    }

    const finalQuestionIds = [...existingQuestionIds];
    const persistedCustomQuestions: PersistedCustomQuestion[] = [];
    const currentYear = new Date().getFullYear();

    for (const customQ of customQuestionsList) {
      const qText = (customQ.text || "").trim();
      if (!qText) {
        throw new AppError(
          "O enunciado de todas as questões autorais é obrigatório.",
          400
        );
      }

      const rawOpts = Array.isArray(customQ.options) ? customQ.options : [];
      if (rawOpts.length < 2) {
        throw new AppError(
          "Cada questão autoral deve possuir no mínimo 2 alternativas.",
          400
        );
      }

      const normalizedOptions: string[] = rawOpts.map((opt) =>
        typeof opt === "string" ? opt.trim() : String(opt?.text || "").trim()
      );

      let correctIdx = Number(customQ.correctAnswer ?? 0);
      if (
        Number.isNaN(correctIdx) ||
        correctIdx < 0 ||
        correctIdx >= normalizedOptions.length
      ) {
        correctIdx = 0;
      }

      const qDiff =
        normalizeDifficulty(customQ.difficulty) || normalizedDiff || "MEDIUM";
      const defaultErrorRate =
        qDiff === "EASY" ? 30.0 : qDiff === "HARD" ? 75.0 : 50.0;

      const createdQuestion = await prisma.question.create({
        data: {
          year: customQ.year || currentYear,
          area: customQ.area || resolvedSubject?.name || "Geral",
          subject:
            customQ.subject || resolvedSubject?.name || resolvedTopicName,
          topic:
            customQ.topic || resolvedTopicRecord?.name || resolvedTopicName,
          subjectId: customQ.subjectId || resolvedSubject?.id || null,
          topicId: customQ.topicId || resolvedTopicRecord?.id || null,
          difficulty: qDiff,
          errorRate: defaultErrorRate,
          text: qText,
          options: normalizedOptions,
          correctAnswer: correctIdx,
          explanation:
            customQ.explanation?.trim() ||
            "Questão autoral elaborada pelo professor da turma.",
        },
      });

      finalQuestionIds.push(createdQuestion.id);
      persistedCustomQuestions.push({
        id: createdQuestion.id,
        text: createdQuestion.text,
        options: normalizedOptions,
        correctAnswer: createdQuestion.correctAnswer,
        explanation: createdQuestion.explanation,
        difficulty: createdQuestion.difficulty,
        subject: createdQuestion.subject,
        topic: createdQuestion.topic,
        subjectId: createdQuestion.subjectId,
        topicId: createdQuestion.topicId,
        year: createdQuestion.year,
      });
    }

    return {
      questionIds: finalQuestionIds,
      persistedCustomQuestions,
    };
  }
}

export const taskBankService = new TaskBankService();
