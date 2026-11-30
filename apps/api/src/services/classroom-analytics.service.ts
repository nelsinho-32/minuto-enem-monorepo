import fs from "fs";
import path from "path";
import { Role } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { AppError } from "../errors/AppError";
import type { IpeTaxonomyEntry } from "./study-plan.service";

// Taxas médias empíricas reais de acerto nacional por disciplina (Microdados INEP 2024–2025, N = 366 itens válidos, Relatório 3)
const INEP_DISCIPLINE_ACCURACY_2024_2025: Record<string, number> = {
  física: 28.7,
  fisica: 28.7,
  química: 29.3,
  quimica: 29.3,
  matemática: 30.4,
  matematica: 30.4,
  espanhol: 36.2,
  filosofia: 37.2,
  biologia: 37.5,
  sociologia: 39.8,
  literatura: 41.1,
  tics: 41.2,
  geografia: 41.3,
  história: 42.3,
  historia: 42.3,
  artes: 45.3,
  "língua portuguesa": 47.7,
  português: 47.7,
  portugues: 47.7,
  inglês: 59.6,
  ingles: 59.6,
  "educação física": 64.6,
  "educacao fisica": 64.6,
};

let cachedIpeTaxonomy: IpeTaxonomyEntry[] | null = null;
function getIpeTaxonomy(): IpeTaxonomyEntry[] {
  if (cachedIpeTaxonomy) return cachedIpeTaxonomy;
  try {
    const p = path.resolve(__dirname, "../../prisma/data/ipe-taxonomy.json");
    if (fs.existsSync(p)) {
      cachedIpeTaxonomy = JSON.parse(fs.readFileSync(p, "utf-8")) as IpeTaxonomyEntry[];
      return cachedIpeTaxonomy;
    }
  } catch {
    // fallback vazio
  }
  cachedIpeTaxonomy = [];
  return cachedIpeTaxonomy;
}

function findIpeForTopicOrSubject(topic?: string | null, subject?: string | null): {
  ipeScore: number;
  priorityTier: "MAXIMA" | "ALTA" | "MEDIA" | "COMPLEMENTAR";
  isEmerging: boolean;
  matchedTopic: string;
} {
  const taxonomy = getIpeTaxonomy();
  const normTopic = (topic || "").toLowerCase().trim();
  const normSubject = (subject || "").toLowerCase().trim();

  if (normTopic) {
    const exactOrPartial = taxonomy.find(
      (t) =>
        t.topic.toLowerCase().includes(normTopic) ||
        normTopic.includes(t.topic.toLowerCase().slice(0, 14))
    );
    if (exactOrPartial) {
      return {
        ipeScore: exactOrPartial.ipeScore,
        priorityTier: exactOrPartial.priorityTier,
        isEmerging: exactOrPartial.isEmerging,
        matchedTopic: exactOrPartial.topic,
      };
    }
  }

  const byDiscipline = taxonomy.find(
    (t) =>
      t.discipline.toLowerCase().includes(normSubject) ||
      normSubject.includes(t.discipline.toLowerCase())
  );
  if (byDiscipline) {
    return {
      ipeScore: byDiscipline.ipeScore,
      priorityTier: byDiscipline.priorityTier,
      isEmerging: byDiscipline.isEmerging,
      matchedTopic: byDiscipline.topic,
    };
  }

  return {
    ipeScore: 85.0,
    priorityTier: "MAXIMA",
    isEmerging: false,
    matchedTopic: topic || subject || "Conteúdo Estrutural ENEM",
  };
}

function resolveQuestionNationalAccuracy(question?: {
  nationalAccuracyPct?: number | null;
  errorRate?: number | null;
  subject?: string | null;
} | null): number {
  if (
    typeof question?.nationalAccuracyPct === "number" &&
    !Number.isNaN(question.nationalAccuracyPct)
  ) {
    return Number(question.nationalAccuracyPct.toFixed(1));
  }
  const subjKey = (question?.subject || "").toLowerCase().trim();
  if (subjKey && INEP_DISCIPLINE_ACCURACY_2024_2025[subjKey] !== undefined) {
    return INEP_DISCIPLINE_ACCURACY_2024_2025[subjKey];
  }
  if (typeof question?.errorRate === "number" && !Number.isNaN(question.errorRate)) {
    return Number(Math.max(5, Math.min(95, 100 - question.errorRate)).toFixed(1));
  }
  return 38.5;
}

export class ClassroomAnalyticsService {
  /**
   * Comparativo de Desempenho Anônimo na Turma + Benchmark "Turma vs. Média Nacional INEP":
   * Calcula a taxa de acerto do aluno comparada à média da turma, ao Top 25% e às taxas
   * nacionais oficiais dos Microdados INEP (2024–2025), destacando tópicos de Prioridade Máxima
   * (IPE >= 82) em que a turma está abaixo da média brasileira.
   * Mantém estrito isolamento por `schoolId` e `classroomId`.
   */
  async getAnonymousBenchmark(params: {
    classroomId: string;
    requesterId: string;
    role: Role;
    schoolId?: string | null;
  }) {
    const classroom = await prisma.classroom.findUnique({
      where: { id: params.classroomId },
      select: {
        id: true,
        name: true,
        schoolId: true,
        teacherId: true,
        students: { select: { id: true } },
      },
    });

    if (!classroom) {
      throw new AppError("Turma não encontrada.", 404);
    }

    // Isolamento estrito por schoolId e classroomId
    if (
      params.schoolId &&
      classroom.schoolId &&
      params.role !== Role.ADMIN &&
      classroom.schoolId !== params.schoolId
    ) {
      throw new AppError("Acesso negado: turma pertence a outra instituição escolar.", 403);
    }

    const studentIds = classroom.students.map((s) => s.id);
    const isEnrolled = studentIds.includes(params.requesterId);
    const isOwner = classroom.teacherId === params.requesterId;
    const isSchoolAdmin =
      params.role === Role.ADMIN ||
      (params.role === Role.SCHOOL &&
        Boolean(classroom.schoolId) &&
        classroom.schoolId === params.schoolId);

    if (!isEnrolled && !isOwner && !isSchoolAdmin) {
      throw new AppError("Você não tem acesso a esta turma.", 403);
    }

    if (studentIds.length === 0) {
      return {
        classroomId: classroom.id,
        classroomName: classroom.name,
        schoolId: classroom.schoolId,
        participantsCount: 0,
        myAccuracyPercent: 0,
        myAnsweredCount: 0,
        classAverageAccuracyPercent: 0,
        classTop25AccuracyPercent: 0,
        inepNationalAverageAccuracyPercent: 38.5,
        classVsInepDeltaPercent: 0,
        percentileRank: 50,
        positionBand: "Sem dados suficientes",
        areaComparisons: [],
        criticalIpeGapsBelowNational: [],
        sourceAttribution:
          "Fontes: Microdados Oficiais INEP 2024–2025 (N = 366 itens válidos) • Índice IPE Minuto Enem",
      };
    }

    const attempts = await prisma.questionAttempt.findMany({
      where: { userId: { in: studentIds } },
      select: {
        userId: true,
        isCorrect: true,
        question: {
          select: {
            area: true,
            subject: true,
            topic: true,
            errorRate: true,
            nationalAccuracyPct: true,
            isAnnulled: true,
          },
        },
      },
    });

    const validAttempts = attempts.filter((a) => !a.question?.isAnnulled);

    const byStudent = new Map<string, { total: number; correct: number }>();
    for (const stId of studentIds) {
      byStudent.set(stId, { total: 0, correct: 0 });
    }

    const byAreaClass = new Map<
      string,
      { total: number; correct: number; nationalAccSum: number }
    >();
    const byAreaMe = new Map<string, { total: number; correct: number }>();
    const byTopicClass = new Map<
      string,
      {
        subject: string;
        topic: string;
        area: string;
        total: number;
        correct: number;
        nationalAccSum: number;
      }
    >();

    let totalNationalAccSum = 0;

    for (const att of validAttempts) {
      const natAcc = resolveQuestionNationalAccuracy(att.question);
      totalNationalAccSum += natAcc;

      const s = byStudent.get(att.userId) || { total: 0, correct: 0 };
      s.total += 1;
      if (att.isCorrect) s.correct += 1;
      byStudent.set(att.userId, s);

      const area = att.question?.area || "Geral";
      const ac = byAreaClass.get(area) || { total: 0, correct: 0, nationalAccSum: 0 };
      ac.total += 1;
      if (att.isCorrect) ac.correct += 1;
      ac.nationalAccSum += natAcc;
      byAreaClass.set(area, ac);

      if (att.userId === params.requesterId) {
        const am = byAreaMe.get(area) || { total: 0, correct: 0 };
        am.total += 1;
        if (att.isCorrect) am.correct += 1;
        byAreaMe.set(area, am);
      }

      const subject = att.question?.subject || "Geral";
      const topic = att.question?.topic || subject;
      const tKey = `${subject}::${topic}`;
      const tc = byTopicClass.get(tKey) || {
        subject,
        topic,
        area,
        total: 0,
        correct: 0,
        nationalAccSum: 0,
      };
      tc.total += 1;
      if (att.isCorrect) tc.correct += 1;
      tc.nationalAccSum += natAcc;
      byTopicClass.set(tKey, tc);
    }

    const accuracies: number[] = [];
    for (const [, stats] of byStudent.entries()) {
      const acc = stats.total > 0 ? Math.round((stats.correct / stats.total) * 100) : 0;
      accuracies.push(acc);
    }
    accuracies.sort((a, b) => a - b);

    const myStats = byStudent.get(params.requesterId) || { total: 0, correct: 0 };
    const myAccuracyPercent =
      myStats.total > 0 ? Math.round((myStats.correct / myStats.total) * 100) : 0;

    const classAverageAccuracyPercent =
      accuracies.length > 0
        ? Math.round(accuracies.reduce((a, b) => a + b, 0) / accuracies.length)
        : 0;

    const inepNationalAverageAccuracyPercent =
      validAttempts.length > 0
        ? Number((totalNationalAccSum / validAttempts.length).toFixed(1))
        : 38.5;

    const classVsInepDeltaPercent = Number(
      (classAverageAccuracyPercent - inepNationalAverageAccuracyPercent).toFixed(1)
    );

    const p75Index = Math.min(
      accuracies.length - 1,
      Math.max(0, Math.floor(accuracies.length * 0.75))
    );
    const classTop25AccuracyPercent = accuracies[p75Index] ?? classAverageAccuracyPercent;

    const belowOrEqualCount = accuracies.filter((a) => a <= myAccuracyPercent).length;
    const percentileRank =
      accuracies.length > 0
        ? Math.min(
            99,
            Math.max(1, Math.round((belowOrEqualCount / accuracies.length) * 100))
          )
        : 50;

    const positionBand =
      percentileRank >= 85
        ? "Top 15% da Turma"
        : percentileRank >= 65
          ? "Acima da Média da Turma"
          : percentileRank >= 45
            ? "Na Média da Turma"
            : "Foco em Recuperação";

    const areaComparisons = Array.from(byAreaClass.entries()).map(([area, cStats]) => {
      const mStats = byAreaMe.get(area) || { total: 0, correct: 0 };
      const classAcc =
        cStats.total > 0 ? Math.round((cStats.correct / cStats.total) * 100) : 0;
      const inepAreaAvg =
        cStats.total > 0
          ? Number((cStats.nationalAccSum / cStats.total).toFixed(1))
          : 38.5;
      return {
        area,
        classAccuracyPercent: classAcc,
        myAccuracyPercent:
          mStats.total > 0 ? Math.round((mStats.correct / mStats.total) * 100) : 0,
        inepNationalAccuracyPercent: inepAreaAvg,
        deltaVsNationalPercent: Number((classAcc - inepAreaAvg).toFixed(1)),
      };
    });

    // Destaca tópicos de Prioridade Máxima (IPE >= 82) onde a turma está abaixo da média nacional do INEP
    const criticalIpeGapsBelowNational = Array.from(byTopicClass.values())
      .map((t) => {
        const classAcc = t.total > 0 ? Math.round((t.correct / t.total) * 100) : 0;
        const nationalAcc =
          t.total > 0 ? Number((t.nationalAccSum / t.total).toFixed(1)) : 38.5;
        const ipeMeta = findIpeForTopicOrSubject(t.topic, t.subject);
        return {
          subject: t.subject,
          topic: ipeMeta.matchedTopic,
          area: t.area,
          totalAttempts: t.total,
          classAccuracyPercent: classAcc,
          nationalAccuracyPercent: nationalAcc,
          gapBelowNationalPercent: Number((nationalAcc - classAcc).toFixed(1)),
          ipeScore: ipeMeta.ipeScore,
          priorityTier: ipeMeta.priorityTier,
          isEmerging: ipeMeta.isEmerging,
        };
      })
      .filter((item) => item.ipeScore >= 82.0 && item.classAccuracyPercent < item.nationalAccuracyPercent)
      .sort((a, b) => b.ipeScore - a.ipeScore || b.gapBelowNationalPercent - a.gapBelowNationalPercent)
      .slice(0, 5);

    return {
      classroomId: classroom.id,
      classroomName: classroom.name,
      schoolId: classroom.schoolId,
      participantsCount: studentIds.length,
      myAccuracyPercent,
      myAnsweredCount: myStats.total,
      classAverageAccuracyPercent,
      classTop25AccuracyPercent,
      inepNationalAverageAccuracyPercent,
      classVsInepDeltaPercent,
      percentileRank,
      positionBand,
      areaComparisons,
      criticalIpeGapsBelowNational,
      sourceAttribution:
        "Fontes: Microdados Oficiais INEP 2024–2025 (N = 366 itens válidos) • Índice IPE Minuto Enem",
    };
  }

  /**
   * Mapa de Calor de Dificuldades da Turma (para o PROFESSOR / ESCOLA):
   * Agrupa erros dos alunos da turma por matéria e tópico, cruzando com a taxa nacional
   * dos Microdados INEP 2024–2025 e com o Índice IPE (>= 82 Prioridade Máxima).
   */
  async getDifficultyHeatmap(params: {
    classroomId: string;
    requesterId: string;
    role: Role;
    schoolId?: string | null;
  }) {
    const classroom = await prisma.classroom.findUnique({
      where: { id: params.classroomId },
      select: {
        id: true,
        name: true,
        schoolId: true,
        teacherId: true,
        students: { select: { id: true } },
      },
    });

    if (!classroom) {
      throw new AppError("Turma não encontrada.", 404);
    }

    if (
      params.schoolId &&
      classroom.schoolId &&
      params.role !== Role.ADMIN &&
      classroom.schoolId !== params.schoolId
    ) {
      throw new AppError("Acesso negado: turma pertence a outra instituição escolar.", 403);
    }

    const isOwner = classroom.teacherId === params.requesterId;
    const isSchoolAdmin =
      params.role === Role.ADMIN ||
      (params.role === Role.SCHOOL &&
        Boolean(classroom.schoolId) &&
        classroom.schoolId === params.schoolId);
    const isEnrolled = classroom.students.some((s) => s.id === params.requesterId);

    if (!isOwner && !isSchoolAdmin && !isEnrolled) {
      throw new AppError("Acesso negado ao mapa de calor desta turma.", 403);
    }

    const studentIds = classroom.students.map((s) => s.id);
    if (studentIds.length === 0) {
      return { classroomId: classroom.id, classroomName: classroom.name, cells: [] };
    }

    const attempts = await prisma.questionAttempt.findMany({
      where: { userId: { in: studentIds } },
      select: {
        isCorrect: true,
        question: {
          select: {
            subject: true,
            topic: true,
            area: true,
            errorRate: true,
            nationalAccuracyPct: true,
            isAnnulled: true,
          },
        },
      },
      take: 1500,
      orderBy: { createdAt: "desc" },
    });

    const cellMap = new Map<
      string,
      {
        subject: string;
        topic: string;
        area: string;
        totalAttempts: number;
        wrongAttempts: number;
        nationalAccSum: number;
      }
    >();

    for (const att of attempts) {
      if (att.question?.isAnnulled) continue;
      const subject = att.question?.subject || "Geral";
      const topic = att.question?.topic || `Tópicos gerais de ${subject}`;
      const area = att.question?.area || "Geral";
      const natAcc = resolveQuestionNationalAccuracy(att.question);
      const key = `${subject}::${topic}`;
      const cur = cellMap.get(key) || {
        subject,
        topic,
        area,
        totalAttempts: 0,
        wrongAttempts: 0,
        nationalAccSum: 0,
      };
      cur.totalAttempts += 1;
      if (!att.isCorrect) cur.wrongAttempts += 1;
      cur.nationalAccSum += natAcc;
      cellMap.set(key, cur);
    }

    const cells = Array.from(cellMap.values())
      .map((cell) => {
        const errorRatePercent =
          cell.totalAttempts > 0
            ? Math.round((cell.wrongAttempts / cell.totalAttempts) * 100)
            : 0;
        const accuracyPercent = 100 - errorRatePercent;
        const nationalAccuracyPercent =
          cell.totalAttempts > 0
            ? Number((cell.nationalAccSum / cell.totalAttempts).toFixed(1))
            : 38.5;
        const ipeMeta = findIpeForTopicOrSubject(cell.topic, cell.subject);
        const belowNationalAndMaxIpe =
          ipeMeta.ipeScore >= 82.0 && accuracyPercent < nationalAccuracyPercent;

        const severity: "CRITICAL" | "WARNING" | "GOOD" =
          errorRatePercent >= 65 || belowNationalAndMaxIpe
            ? "CRITICAL"
            : errorRatePercent >= 40
              ? "WARNING"
              : "GOOD";
        return {
          subject: cell.subject,
          topic: cell.topic,
          area: cell.area,
          totalAttempts: cell.totalAttempts,
          wrongAttempts: cell.wrongAttempts,
          errorRatePercent,
          accuracyPercent,
          nationalAccuracyPercent,
          ipeScore: ipeMeta.ipeScore,
          priorityTier: ipeMeta.priorityTier,
          isEmerging: ipeMeta.isEmerging,
          belowNationalAndMaxIpe,
          severity,
        };
      })
      .sort((a, b) => b.errorRatePercent - a.errorRatePercent || b.ipeScore - a.ipeScore)
      .slice(0, 24);

    return {
      classroomId: classroom.id,
      classroomName: classroom.name,
      schoolId: classroom.schoolId,
      totalAnalyzedAttempts: attempts.length,
      criticalCount: cells.filter((c) => c.severity === "CRITICAL").length,
      warningCount: cells.filter((c) => c.severity === "WARNING").length,
      cells,
      sourceAttribution:
        "Fontes: Microdados Oficiais INEP 2024–2025 • Taxonomia 89 Conteúdos e Índice IPE Minuto Enem",
    };
  }
}

export const classroomAnalyticsService = new ClassroomAnalyticsService();
