import fs from "fs";
import path from "path";
import { prisma } from "../lib/prisma";
import { AppError } from "../errors/AppError";
import { streakService } from "./streak.service";
import { isOfficiallyCalibrated } from "./tri.service";

export interface StudyPlanGenerationInput {
  dailyMinutes?: number;
  targetCourse?: string;
  focusAreas?: string[];
}

export interface IpeTaxonomyEntry {
  area: "LC" | "CH" | "CN" | "MT";
  areaLabel: string;
  discipline: string;
  subjectSlug: string;
  topic: string;
  ipeScore: number;
  priorityTier: "MAXIMA" | "ALTA" | "MEDIA" | "COMPLEMENTAR";
  isEmerging: boolean;
  cycle: number; // 1 a 4
  prerequisites: string[];
}

export interface RankedTopicRecommendation extends IpeTaxonomyEntry {
  userErrorRate: number; // 0..1
  criticalPriority: number;
  prerequisiteLocked: boolean;
  blockingPrerequisites: string[];
}

export const STUDY_CYCLES_METADATA: Record<
  number,
  { cycle: number; title: string; weeks: string; objective: string }
> = {
  1: {
    cycle: 1,
    title: "Ciclo 1: Blindagem da Base e Zona Verde TRI",
    weeks: "Semanas 1–10",
    objective:
      "Eliminar erros em itens fáceis e médios (b < 1,0), consolidando o piso de coerência acima de 600–650 pontos.",
  },
  2: {
    cycle: 2,
    title: "Ciclo 2: Núcleo de Alta Incidência (Prioridade Máxima)",
    weeks: "Semanas 11–22",
    objective:
      "Conquistar volume consistente nos blocos de maior IPE (>= 82,0), rompendo a barreira dos 700+ em MT/CN/CH e 650+ em LC.",
  },
  3: {
    cycle: 3,
    title: "Ciclo 3: Aprofundamento Discriminativo e Emergentes 2027+",
    weeks: "Semanas 23–30",
    objective:
      "Capturar itens de alta discriminação (b >= 1,5) e vetores emergentes (IA, Transição Energética, Testlets).",
  },
  4: {
    cycle: 4,
    title: "Ciclo 4: Simulação Real, Revisão Cirúrgica e Retenção Final",
    weeks: "Semanas 31–36",
    objective:
      "Calibrar gestão de tempo (~3 min/questão), resistência à fadiga e revisão ativa 1–7–21–45 dias pelo Caderno de Erros.",
  },
};

let cachedTaxonomy: IpeTaxonomyEntry[] | null = null;

function loadIpeTaxonomy(): IpeTaxonomyEntry[] {
  if (cachedTaxonomy) return cachedTaxonomy;
  try {
    const filePath = path.resolve(__dirname, "../../prisma/data/ipe-taxonomy.json");
    if (fs.existsSync(filePath)) {
      cachedTaxonomy = JSON.parse(fs.readFileSync(filePath, "utf-8")) as IpeTaxonomyEntry[];
      return cachedTaxonomy;
    }
  } catch {
    // fallback abaixo
  }
  cachedTaxonomy = [
    {
      area: "LC",
      areaLabel: "Linguagens e Códigos",
      discipline: "Língua Portuguesa",
      subjectSlug: "lingua-portuguesa",
      topic: "Interpretação/Leitura",
      ipeScore: 100.0,
      priorityTier: "MAXIMA",
      isEmerging: false,
      cycle: 1,
      prerequisites: ["Leitura de enunciados longos"],
    },
    {
      area: "CN",
      areaLabel: "Ciências da Natureza",
      discipline: "Biologia",
      subjectSlug: "biologia",
      topic: "Ecologia e Impactos",
      ipeScore: 98.7,
      priorityTier: "MAXIMA",
      isEmerging: false,
      cycle: 1,
      prerequisites: ["Citologia básica e bioquímica elementar"],
    },
    {
      area: "MT",
      areaLabel: "Matemática",
      discipline: "Matemática",
      subjectSlug: "matematica",
      topic: "Razão, Proporção, Regra de Três e Escalas",
      ipeScore: 98.5,
      priorityTier: "MAXIMA",
      isEmerging: false,
      cycle: 1,
      prerequisites: ["Aritmética de frações e decimais"],
    },
  ];
  return cachedTaxonomy;
}

function getMondayIsoDate(reference = new Date()): string {
  const d = new Date(reference);
  const day = d.getDay(); // 0=Dom..6=Sab
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d.toISOString().slice(0, 10);
}

export class StudyPlanService {
  /**
   * Fórmula oficial do Relatório 8 (Minuto Enem):
   * criticalPriority = ipeScore * (0.4 + 0.6 * userErrorRate)
   * onde `userErrorRate` está no intervalo [0, 1].
   */
  computeCriticalPriority(ipeScore: number, userErrorRateInput: number): number {
    const clampedErrorRate = Math.min(1, Math.max(0, Number(userErrorRateInput) || 0));
    const safeIpe = Math.min(100, Math.max(0, Number(ipeScore) || 0));
    return Number((safeIpe * (0.4 + 0.6 * clampedErrorRate)).toFixed(2));
  }

  /**
   * Ordena os 89 conteúdos da taxonomia IPE combinando:
   * 1. Sequência de Pré-Requisitos e 4 Ciclos:
   *    - Enquanto uma disciplina apresentar taxa de erro alta (>= 45%) nos tópicos de base (Ciclo 1),
   *      os tópicos do Ciclo 1 daquela disciplina precedem os tópicos avançados (Ciclos 2, 3 e 4).
   * 2. Dentro do ciclo liberado, ordena por `criticalPriority = ipeScore * (0.4 + 0.6 * userErrorRate)`.
   */
  rankTopicsByCriticalPriority(
    errorRateByDisciplineOrTopic: Record<string, number>,
    totalResolvedQuestions = 0
  ): {
    recommendedCycle: number;
    cycleMeta: { cycle: number; title: string; weeks: string; objective: string };
    recommendations: RankedTopicRecommendation[];
  } {
    const taxonomy = loadIpeTaxonomy();

    // Verifica por disciplina se a base (Ciclo 1) está vulnerável (errorRate >= 0.45)
    const cycle1WeakDisciplines = new Set<string>();
    for (const entry of taxonomy) {
      if (entry.cycle === 1) {
        const err =
          errorRateByDisciplineOrTopic[entry.topic.toLowerCase()] ??
          errorRateByDisciplineOrTopic[entry.discipline.toLowerCase()] ??
          0.5;
        if (err >= 0.45) {
          cycle1WeakDisciplines.add(entry.discipline.toLowerCase());
        }
      }
    }

    const enriched: RankedTopicRecommendation[] = taxonomy.map((entry) => {
      const rawErr =
        errorRateByDisciplineOrTopic[entry.topic.toLowerCase()] ??
        errorRateByDisciplineOrTopic[entry.discipline.toLowerCase()] ??
        0.5;
      const userErrorRate = Number(Math.min(1, Math.max(0, rawErr)).toFixed(2));
      const criticalPriority = this.computeCriticalPriority(
        entry.ipeScore,
        userErrorRate
      );

      // Se o tópico é de Ciclo >= 2 e a disciplina ainda tem base fraca no Ciclo 1, sinaliza pré-requisito pendente
      const prerequisiteLocked =
        entry.cycle > 1 && cycle1WeakDisciplines.has(entry.discipline.toLowerCase());

      const blockingPrerequisites = prerequisiteLocked ? entry.prerequisites : [];

      return {
        ...entry,
        userErrorRate,
        criticalPriority,
        prerequisiteLocked,
        blockingPrerequisites,
      };
    });

    enriched.sort((a, b) => {
      // 1. Tópicos com pré-requisitos liberados vêm antes dos bloqueados
      if (a.prerequisiteLocked !== b.prerequisiteLocked) {
        return a.prerequisiteLocked ? 1 : -1;
      }
      // 2. Respeita a progressão dos 4 ciclos (Ciclo 1 -> Ciclo 2 -> Ciclo 3 -> Ciclo 4)
      if (a.cycle !== b.cycle) {
        return a.cycle - b.cycle;
      }
      // 3. Dentro do mesmo ciclo, ordena por criticalPriority decrescente
      return b.criticalPriority - a.criticalPriority || b.ipeScore - a.ipeScore;
    });

    // Determina o ciclo atual recomendado para o aluno
    let recommendedCycle = 1;
    if (totalResolvedQuestions >= 180 && cycle1WeakDisciplines.size === 0) {
      recommendedCycle = 3;
    } else if (totalResolvedQuestions >= 60 && cycle1WeakDisciplines.size <= 2) {
      recommendedCycle = 2;
    }

    return {
      recommendedCycle,
      cycleMeta: STUDY_CYCLES_METADATA[recommendedCycle] || STUDY_CYCLES_METADATA[1],
      recommendations: enriched,
    };
  }

  /**
   * Retorna o cronograma semanal da semana atual.
   * Se o aluno ainda não gerou plano para esta semana, gera automaticamente com base nos erros reais.
   */
  async getCurrentWeekPlan(userId: string) {
    const weekStart = getMondayIsoDate();
    const items = await prisma.studyPlanItem.findMany({
      where: { userId, weekStart },
      orderBy: [{ dayOfWeek: "asc" }, { slotOrder: "asc" }],
    });

    if (items.length === 0) {
      return this.generateAdaptivePlan(userId, {});
    }

    const attempts = await prisma.questionAttempt.findMany({
      where: { userId },
      take: 250,
      orderBy: { createdAt: "desc" },
      select: {
        isCorrect: true,
        question: { select: { subject: true, topic: true } },
      },
    });

    const errorMap = this.buildUserErrorRateMap(attempts);
    const ranked = this.rankTopicsByCriticalPriority(errorMap, attempts.length);

    const [overdueTasksCount, dueSm2Count, userGoal] = await Promise.all([
      prisma.task.count({
        where: {
          dueDate: { lt: new Date() },
          classroom: { students: { some: { id: userId } } },
          submissions: { none: { studentId: userId } },
        },
      }),
      prisma.spacedRepetition.count({
        where: { userId, nextReviewDate: { lte: new Date() } },
      }),
      prisma.user.findUnique({
        where: { id: userId },
        select: { targetCourse: true, targetScore: true, dailyStudyGoalMinutes: true },
      }),
    ]);

    const completedCount = items.filter((i) => i.completed).length;
    return {
      weekStart,
      totalItems: items.length,
      completedCount,
      progressPercent:
        items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0,
      currentCycle: ranked.recommendedCycle,
      cycleMeta: ranked.cycleMeta,
      adaptationSummary: {
        overdueTasksCount,
        dueSpacedRepetitionCount: dueSm2Count,
        targetCourse: userGoal?.targetCourse || null,
        targetScore: userGoal?.targetScore || null,
        dailyMinutes: userGoal?.dailyStudyGoalMinutes || 60,
      },
      topRecommendations: ranked.recommendations.slice(0, 8),
      items: this.enrichPlanItemsWithReasons(items, {
        targetCourse: userGoal?.targetCourse,
        targetScore: userGoal?.targetScore,
      }),
    };
  }

  private enrichPlanItemsWithReasons<
    T extends { activityType: string; subject: string; topic: string }
  >(
    items: T[],
    context: { targetCourse?: string | null; targetScore?: number | null }
  ): Array<T & { recommendationReason: string }> {
    const goalLabel = context.targetCourse
      ? `${context.targetCourse}${context.targetScore ? ` (meta ${context.targetScore} pts)` : ""}`
      : "sua meta no ENEM";

    return items.map((item) => {
      let recommendationReason = `Priorizado pelo seu desempenho recente e Índice IPE em ${item.subject}.`;
      if (item.topic.includes("[Tarefa Atrasada]")) {
        recommendationReason =
          "Tarefa escolar com prazo vencido — inserida para recuperação imediata.";
      } else if (item.activityType === "SM2") {
        recommendationReason =
          "Revisão espaçada (1-7-21-45d) disparada por itens com prazo vencido para evitar esquecimento.";
      } else if (item.activityType === "ESSAY") {
        recommendationReason = `Prática semanal de Redação alinhada a ${goalLabel}.`;
      } else if (item.activityType === "SIMULADO") {
        recommendationReason =
          "Nova medição simulada para recalibrar seu diagnóstico e acompanhar evolução.";
      } else if (item.activityType === "LESSON") {
        recommendationReason = `Revisão conceitual recomendada antes da bateria de questões em ${item.subject}.`;
      }
      return { ...item, recommendationReason };
    });
  }

  private buildUserErrorRateMap(
    attempts: Array<{
      isCorrect: boolean;
      question?: { subject?: string | null; topic?: string | null } | null;
    }>
  ): Record<string, number> {
    const counts = new Map<string, { total: number; wrong: number }>();
    for (const att of attempts) {
      const keys = [
        att.question?.subject?.toLowerCase().trim(),
        att.question?.topic?.toLowerCase().trim(),
      ].filter((k): k is string => Boolean(k));

      for (const key of keys) {
        const cur = counts.get(key) || { total: 0, wrong: 0 };
        cur.total += 1;
        if (!att.isCorrect) cur.wrong += 1;
        counts.set(key, cur);
      }
    }

    const map: Record<string, number> = {};
    for (const [key, stats] of counts.entries()) {
      map[key] = stats.total > 0 ? stats.wrong / stats.total : 0.5;
    }
    return map;
  }

  /**
   * Gera (ou regenera) o Cronograma Semanal Adaptativo cruzando:
   * - Fórmula `criticalPriority = ipeScore * (0.4 + 0.6 * userErrorRate)`
   * - Sequência dos 4 ciclos (Ciclo 1: Zona Verde -> Ciclo 2: Prioridade Máxima -> Ciclo 3: Emergentes -> Ciclo 4: Simulação)
   * - Revisões pendentes do SM-2 / Ciclo 1–7–21–45 dias (`SpacedRepetition`)
   */
  async generateAdaptivePlan(
    userId: string,
    input: StudyPlanGenerationInput = {}
  ) {
    const weekStart = getMondayIsoDate();
    const dailyMinutes = Math.min(
      Math.max(Number(input.dailyMinutes) || 60, 30),
      240
    );
    const slotMinutes = Math.max(20, Math.round(dailyMinutes / 2));

    // 1. Consulta histórico recente do aluno
    const attempts = await prisma.questionAttempt.findMany({
      where: { userId },
      take: 250,
      orderBy: { createdAt: "desc" },
      select: {
        isCorrect: true,
        question: { select: { subject: true, area: true, topic: true } },
      },
    });

    const errorMap = this.buildUserErrorRateMap(attempts);
    const ranked = this.rankTopicsByCriticalPriority(errorMap, attempts.length);

    // Seleciona os melhores tópicos desbloqueados respeitando Ciclo 1 -> 4 e criticalPriority
    const subjectQueue = ranked.recommendations.slice(0, 10).map((rec) => ({
      subject: rec.discipline,
      area: rec.areaLabel,
      topic: `[Ciclo ${rec.cycle} • IPE ${rec.ipeScore.toFixed(1)}] ${rec.topic}`,
      rawTopic: rec.topic,
      criticalPriority: rec.criticalPriority,
      cycle: rec.cycle,
    }));

    // 2. Verifica revisões espaçadas pendentes, tarefas atrasadas e meta do estudante
    const [dueSm2Count, overdueTasks, userGoal] = await Promise.all([
      prisma.spacedRepetition.count({
        where: { userId, nextReviewDate: { lte: new Date() } },
      }),
      prisma.task.findMany({
        where: {
          dueDate: { lt: new Date() },
          classroom: { students: { some: { id: userId } } },
          submissions: { none: { studentId: userId } },
        },
        select: { id: true, title: true, topic: true },
        orderBy: { dueDate: "asc" },
        take: 2,
      }),
      prisma.user.findUnique({
        where: { id: userId },
        select: { targetCourse: true, targetScore: true },
      }),
    ]);

    // Monta os blocos de Segunda (1) a Domingo (7)
    const newItems: Array<{
      userId: string;
      dayOfWeek: number;
      slotOrder: number;
      subject: string;
      area: string;
      topic: string;
      durationMinutes: number;
      activityType: string;
      weekStart: string;
    }> = [];

    for (let day = 1; day <= 5; day++) {
      const primary = subjectQueue[(day - 1) % subjectQueue.length];
      const secondary = subjectQueue[(day + 2) % subjectQueue.length];
      const overdueForDay = overdueTasks[day - 1];

      newItems.push({
        userId,
        dayOfWeek: day,
        slotOrder: 0,
        subject: overdueForDay ? overdueForDay.topic || primary.subject : primary.subject,
        area: primary.area,
        topic: overdueForDay
          ? `[Tarefa Atrasada] ${overdueForDay.title} — ${overdueForDay.topic}`
          : primary.topic,
        durationMinutes: slotMinutes,
        activityType: overdueForDay
          ? "QUESTIONS"
          : day % 2 === 1
            ? "LESSON"
            : "QUESTIONS",
        weekStart,
      });

      newItems.push({
        userId,
        dayOfWeek: day,
        slotOrder: 1,
        subject:
          dueSm2Count > 0 && day % 2 === 0 ? "Revisão 1-7-21-45d" : secondary.subject,
        area:
          dueSm2Count > 0 && day % 2 === 0 ? "Multidisciplinar" : secondary.area,
        topic:
          dueSm2Count > 0 && day % 2 === 0
            ? `Revisão Ativa Espaçada 1–7–21–45 dias (${Math.min(dueSm2Count, 10)} questões prioritárias)`
            : `Bateria Zona Verde (8–12 questões) — ${secondary.rawTopic}`,
        durationMinutes: slotMinutes,
        activityType: dueSm2Count > 0 && day % 2 === 0 ? "SM2" : "QUESTIONS",
        weekStart,
      });
    }

    // Sábado (6): Oficina de Redação Nota 1000 (Cartilha 2026) + Revisão Crítica IPE
    newItems.push({
      userId,
      dayOfWeek: 6,
      slotOrder: 0,
      subject: "Redação",
      area: "Linguagens e Códigos",
      topic: "Oficina Nota 1000 (Cartilha INEP 2026 — Repertório Produtivo e 5 Elementos C5)",
      durationMinutes: Math.max(45, slotMinutes),
      activityType: "ESSAY",
      weekStart,
    });
    newItems.push({
      userId,
      dayOfWeek: 6,
      slotOrder: 1,
      subject: subjectQueue[0].subject,
      area: subjectQueue[0].area,
      topic: `Prioridade Crítica (${subjectQueue[0].criticalPriority} pts): ${subjectQueue[0].rawTopic}`,
      durationMinutes: slotMinutes,
      activityType: "QUESTIONS",
      weekStart,
    });

    // Domingo (7): Simulado Cronometrado + Diagnóstico Zona Verde TRI
    newItems.push({
      userId,
      dayOfWeek: 7,
      slotOrder: 0,
      subject: "Simulado ENEM",
      area: "Todas as Áreas",
      topic: `Simulado Cronometrado + Diagnóstico Zona Verde TRI${input.targetCourse ? ` (${input.targetCourse})` : ""}`,
      durationMinutes: Math.max(45, dailyMinutes),
      activityType: "SIMULADO",
      weekStart,
    });

    await prisma.$transaction(async (tx) => {
      await tx.studyPlanItem.deleteMany({
        where: { userId, weekStart },
      });
      await tx.studyPlanItem.createMany({
        data: newItems,
      });
    });

    const saved = await prisma.studyPlanItem.findMany({
      where: { userId, weekStart },
      orderBy: [{ dayOfWeek: "asc" }, { slotOrder: "asc" }],
    });

    return {
      weekStart,
      totalItems: saved.length,
      completedCount: 0,
      progressPercent: 0,
      currentCycle: ranked.recommendedCycle,
      cycleMeta: ranked.cycleMeta,
      adaptationSummary: {
        overdueTasksCount: overdueTasks.length,
        dueSpacedRepetitionCount: dueSm2Count,
        targetCourse: userGoal?.targetCourse || input.targetCourse || null,
        targetScore: userGoal?.targetScore || null,
        dailyMinutes,
      },
      prioritizedSubjects: Array.from(
        new Set(ranked.recommendations.slice(0, 4).map((w) => w.discipline))
      ).slice(0, 3),
      topRecommendations: ranked.recommendations.slice(0, 8),
      items: this.enrichPlanItemsWithReasons(saved, {
        targetCourse: userGoal?.targetCourse || input.targetCourse,
        targetScore: userGoal?.targetScore,
      }),
    };
  }

  /**
   * Marca ou desmarca um bloco do cronograma como concluído.
   * Ao concluir, credita +20 XP e registra atividade diária na ofensiva.
   */
  async togglePlanItem(itemId: string, userId: string) {
    const existing = await prisma.studyPlanItem.findFirst({
      where: { id: itemId, userId },
    });

    if (!existing) {
      throw new AppError("Bloco do plano de estudos não encontrado.", 404);
    }

    const nextCompleted = !existing.completed;
    const updated = await prisma.studyPlanItem.update({
      where: { id: existing.id },
      data: {
        completed: nextCompleted,
        completedAt: nextCompleted ? new Date() : null,
      },
    });

    let xpAwarded = 0;
    if (nextCompleted) {
      xpAwarded = 20;
      await prisma.user.update({
        where: { id: userId },
        data: { xp: { increment: xpAwarded } },
      });
      await streakService.registerActivity(userId, "STUDY_PLAN").catch(() => {});
    }

    return { item: updated, xpAwarded };
  }

  /**
   * Reagenda uma atividade não concluída para outro dia da semana (1=Seg .. 7=Dom).
   */
  async reschedulePlanItem(itemId: string, userId: string, dayOfWeek: number) {
    const targetDay = Math.min(7, Math.max(1, Math.round(Number(dayOfWeek) || 1)));
    const existing = await prisma.studyPlanItem.findFirst({
      where: { id: itemId, userId },
    });
    if (!existing) {
      throw new AppError("Bloco do plano de estudos não encontrado.", 404);
    }

    const updated = await prisma.studyPlanItem.update({
      where: { id: existing.id },
      data: { dayOfWeek: targetDay },
    });
    return { item: updated };
  }

  /**
   * Registra uma sessão de foco concluída (Pomodoro) e credita XP proporcional.
   */
  async recordFocusSession(
    userId: string,
    input: { subject?: string; mode?: string; durationMinutes?: number }
  ) {
    const durationMinutes = Math.min(
      180,
      Math.max(1, Math.round(Number(input.durationMinutes) || 25))
    );
    const mode = String(input.mode || "FOCUS_25").trim();
    const subject = input.subject?.trim() || "Geral";

    const session = await prisma.focusSession.create({
      data: {
        userId,
        subject,
        mode,
        durationMinutes,
      },
    });

    const xpEarned = Math.max(5, Math.round(durationMinutes * 0.8));
    await prisma.user.update({
      where: { id: userId },
      data: { xp: { increment: xpEarned } },
    });
    await streakService.registerActivity(userId, "FOCUS_POMODORO").catch(() => {});

    return { session, xpEarned };
  }

  /**
   * Atualiza as metas diárias e semanais personalizadas de estudo do aluno.
   */
  async updateStudyGoals(
    userId: string,
    input: { dailyStudyGoalMinutes?: number; weeklyStudyGoalMinutes?: number }
  ) {
    const daily =
      input.dailyStudyGoalMinutes !== undefined
        ? Math.min(480, Math.max(15, Math.round(Number(input.dailyStudyGoalMinutes))))
        : undefined;
    const weekly =
      input.weeklyStudyGoalMinutes !== undefined
        ? Math.min(3360, Math.max(60, Math.round(Number(input.weeklyStudyGoalMinutes))))
        : undefined;

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(daily !== undefined ? { dailyStudyGoalMinutes: daily } : {}),
        ...(weekly !== undefined ? { weeklyStudyGoalMinutes: weekly } : {}),
      },
      select: {
        id: true,
        dailyStudyGoalMinutes: true,
        weeklyStudyGoalMinutes: true,
      },
    });

    return updated;
  }

  /**
   * Relatório de Tempo & Rendimento por Hora Estudada:
   * cruza sessões de foco + tempo em questões com a taxa de acertos na semana.
   */
  async getStudyTimeReport(userId: string) {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfWeek = new Date(now.getTime() - 7 * 86_400_000);

    const [user, sessionsWeek, attemptsWeek] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          dailyStudyGoalMinutes: true,
          weeklyStudyGoalMinutes: true,
        },
      }),
      prisma.focusSession.findMany({
        where: { userId, createdAt: { gte: startOfWeek } },
        orderBy: { createdAt: "desc" },
      }),
      prisma.questionAttempt.findMany({
        where: { userId, createdAt: { gte: startOfWeek } },
        select: { isCorrect: true, timeSpentMs: true, createdAt: true },
      }),
    ]);

    const dailyGoalMinutes = user?.dailyStudyGoalMinutes || 60;
    const weeklyGoalMinutes = user?.weeklyStudyGoalMinutes || 360;

    const focusMinutesToday = sessionsWeek
      .filter((s) => s.createdAt >= startOfToday)
      .reduce((acc, s) => acc + s.durationMinutes, 0);
    const focusMinutesWeek = sessionsWeek.reduce((acc, s) => acc + s.durationMinutes, 0);

    const questionTimeMinutesToday = Math.round(
      attemptsWeek
        .filter((a) => a.createdAt >= startOfToday)
        .reduce((acc, a) => acc + (a.timeSpentMs || 45_000), 0) / 60_000
    );
    const questionTimeMinutesWeek = Math.round(
      attemptsWeek.reduce((acc, a) => acc + (a.timeSpentMs || 45_000), 0) / 60_000
    );

    const totalMinutesToday = focusMinutesToday + questionTimeMinutesToday;
    const totalMinutesWeek = focusMinutesWeek + questionTimeMinutesWeek;

    const totalQuestionsWeek = attemptsWeek.length;
    const correctQuestionsWeek = attemptsWeek.filter((a) => a.isCorrect).length;
    const accuracyPercentWeek =
      totalQuestionsWeek > 0
        ? Math.round((correctQuestionsWeek / totalQuestionsWeek) * 100)
        : 0;

    const hoursStudiedWeek = Math.max(0.25, totalMinutesWeek / 60);
    const questionsPerStudyHour =
      totalMinutesWeek > 0 ? Math.round(totalQuestionsWeek / hoursStudiedWeek) : 0;
    const correctPerStudyHour =
      totalMinutesWeek > 0 ? Math.round(correctQuestionsWeek / hoursStudiedWeek) : 0;

    return {
      dailyGoalMinutes,
      weeklyGoalMinutes,
      focusMinutesToday,
      focusMinutesWeek,
      totalMinutesToday,
      totalMinutesWeek,
      dailyProgressPercent: Math.min(
        100,
        Math.round((totalMinutesToday / Math.max(1, dailyGoalMinutes)) * 100)
      ),
      weeklyProgressPercent: Math.min(
        100,
        Math.round((totalMinutesWeek / Math.max(1, weeklyGoalMinutes)) * 100)
      ),
      sessionsCountWeek: sessionsWeek.length,
      totalQuestionsWeek,
      correctQuestionsWeek,
      accuracyPercentWeek,
      questionsPerStudyHour,
      correctPerStudyHour,
    };
  }

  /**
   * Diagnóstico explicável de domínio de habilidades (Pontos Fortes, Lacunas, Próximos Passos e Progresso).
   * Distingue explicitamente dados oficiais do INEP, estimativas pedagógicas e conteúdo inédito/autoral.
   */
  async getSkillMasteryDiagnostic(
    actor: { id: string; role: string; schoolId?: string | null },
    requestedStudentId?: string
  ) {
    const targetStudentId = requestedStudentId || actor.id;

    if (actor.role === "STUDENT" && targetStudentId !== actor.id) {
      throw new AppError("Estudante só pode visualizar o próprio diagnóstico de habilidades.", 403);
    }

    if (actor.role === "TEACHER" && targetStudentId !== actor.id) {
      const teaches = await prisma.classroom.findFirst({
        where: {
          teacherId: actor.id,
          ...(actor.schoolId ? { schoolId: actor.schoolId } : {}),
          students: { some: { id: targetStudentId } },
        },
        select: { id: true },
      });
      if (!teaches) {
        throw new AppError("Professor só pode revisar a evolução de alunos das próprias turmas.", 403);
      }
    }

    if (actor.role === "SCHOOL" && targetStudentId !== actor.id) {
      const targetUser = await prisma.user.findUnique({
        where: { id: targetStudentId },
        select: { schoolId: true },
      });
      if (!targetUser || targetUser.schoolId !== actor.schoolId) {
        throw new AppError("Gestor só pode revisar estudantes da própria escola.", 403);
      }
    }

    const [attempts, recentPlanItems] = await Promise.all([
      prisma.questionAttempt.findMany({
        where: { userId: targetStudentId },
        include: {
          question: {
            select: {
              id: true,
              area: true,
              subject: true,
              topic: true,
              applicationType: true,
              calibrationStatus: true,
              paramA: true, paramB: true, paramC: true,
              isCustom: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 500,
      }),
      prisma.studyPlanItem.findMany({
        where: { userId: targetStudentId },
        orderBy: [{ weekStart: "desc" }, { dayOfWeek: "asc" }],
        take: 42,
      }),
    ]);
    const taxonomy = loadIpeTaxonomy();
    const taxonomyMap = new Map<string, IpeTaxonomyEntry>();
    for (const entry of taxonomy) {
      taxonomyMap.set(`${entry.discipline.toLowerCase()}::${entry.topic.toLowerCase()}`, entry);
    }

    type SkillAccumulator = {
      subject: string;
      topic: string;
      area: string;
      attempts: number;
      correct: number;
      officialInepCount: number;
      pedagogicalEstimateCount: number;
      ineditoOrCustomCount: number;
    };

    const grouped = new Map<string, SkillAccumulator>();
    for (const att of attempts) {
      const subject = att.question.subject || "Geral";
      const topic = att.question.topic || subject;
      const key = `${subject.toLowerCase()}::${topic.toLowerCase()}`;
      const existing = grouped.get(key) || {
        subject,
        topic,
        area: att.question.area || "ENEM",
        attempts: 0,
        correct: 0,
        officialInepCount: 0,
        pedagogicalEstimateCount: 0,
        ineditoOrCustomCount: 0,
      };
      existing.attempts += 1;
      if (att.isCorrect) existing.correct += 1;
      if (att.question.applicationType === "REGULAR" && isOfficiallyCalibrated(att.question)) {
        existing.officialInepCount += 1;
      } else {
        existing.pedagogicalEstimateCount += 1;
      }
      if (att.question.isCustom || att.question.applicationType === "INEDITO") {
        existing.ineditoOrCustomCount += 1;
      }
      grouped.set(key, existing);
    }

    const skills = Array.from(grouped.entries()).map(([key, acc]) => {
      const accuracyPercent = Math.round((acc.correct / Math.max(1, acc.attempts)) * 100);
      const tax = taxonomyMap.get(key);
      const masteryLevel: "STRENGTH" | "DEVELOPING" | "GAP" =
        accuracyPercent >= 75 && acc.attempts >= 2
          ? "STRENGTH"
          : accuracyPercent >= 50
            ? "DEVELOPING"
            : "GAP";

      const provenanceLabel =
        acc.officialInepCount > 0 && acc.ineditoOrCustomCount === 0
          ? "Dados Oficiais INEP"
          : acc.officialInepCount > 0
            ? "Misto (Dados Oficiais INEP + Conteúdo Inédito/Estimativa)"
            : "Estimativa Pedagógica / Conteúdo Inédito";

      return {
        subject: acc.subject,
        topic: acc.topic,
        area: acc.area,
        attempts: acc.attempts,
        correct: acc.correct,
        accuracyPercent,
        masteryLevel,
        ipeScore: tax?.ipeScore ?? null,
        prerequisites: tax?.prerequisites ?? [],
        dataProvenance: {
          label: provenanceLabel,
          officialInepCount: acc.officialInepCount,
          pedagogicalEstimateCount: acc.pedagogicalEstimateCount,
          ineditoOrCustomCount: acc.ineditoOrCustomCount,
        },
        explanation:
          masteryLevel === "GAP"
            ? `Lacuna detectada em ${acc.topic}: ${acc.correct}/${acc.attempts} acertos (${accuracyPercent}%). Base: ${provenanceLabel}.`
            : masteryLevel === "STRENGTH"
              ? `Ponto forte em ${acc.topic}: ${acc.correct}/${acc.attempts} acertos (${accuracyPercent}%). Base: ${provenanceLabel}.`
              : `Em consolidação em ${acc.topic}: ${acc.correct}/${acc.attempts} acertos (${accuracyPercent}%). Base: ${provenanceLabel}.`,
      };
    });

    const strengths = skills.filter((s) => s.masteryLevel === "STRENGTH");
    const gaps = skills
      .filter((s) => s.masteryLevel === "GAP")
      .sort((a, b) => a.accuracyPercent - b.accuracyPercent || (b.ipeScore ?? 0) - (a.ipeScore ?? 0));

    const recommendedSessions = (gaps.length > 0 ? gaps : skills.filter((s) => s.masteryLevel === "DEVELOPING"))
      .slice(0, 5)
      .map((item) => ({
        subject: item.subject,
        topic: item.topic,
        durationMinutes: 25,
        activityType: "TARGETED_QUESTIONS",
        prerequisites: item.prerequisites,
        rationale: item.explanation,
        provenance: item.dataProvenance,
      }));

    // Histórico semanal de evolução para estudante e professor
    const weeklyMap = new Map<string, { weekStart: string; totalSlots: number; completedSlots: number }>();
    for (const slot of recentPlanItems) {
      const cur = weeklyMap.get(slot.weekStart) || {
        weekStart: slot.weekStart,
        totalSlots: 0,
        completedSlots: 0,
      };
      cur.totalSlots += 1;
      if (slot.completed) cur.completedSlots += 1;
      weeklyMap.set(slot.weekStart, cur);
    }

    return {
      studentId: targetStudentId,
      totalAttemptsAnalyzed: attempts.length,
      strengths,
      gaps,
      nextSteps: recommendedSessions,
      evolutionHistory: Array.from(weeklyMap.values()),
    };
  }
}

export const studyPlanService = new StudyPlanService();
