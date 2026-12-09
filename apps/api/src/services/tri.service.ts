import {
  TriItemMetricsSchema,
  TriSimulationAnswerInputSchema,
  ENEM_TRI_AREA_SCALES,
  ENEM_OFFICIAL_NATIONAL_AVERAGES_2021_2025,
  TRI_SOURCE_BADGE,
  resolveTriAreaCode,
  getTriAreaScale,
  calculateAsymmetricAreaTriScore,
  type TriItemMetrics,
  type TriSimulationAnswerInput,
  type TriCoherenceAlert,
  type TriAreaCode,
  type EnemTriAreaScale,
} from "@minuto-enem/shared";
import { prisma } from "../lib/prisma";
import { AppError } from "../errors/AppError";

export {
  TriItemMetricsSchema,
  TriSimulationAnswerInputSchema,
  ENEM_TRI_AREA_SCALES,
  ENEM_OFFICIAL_NATIONAL_AVERAGES_2021_2025,
  TRI_SOURCE_BADGE,
  resolveTriAreaCode,
  getTriAreaScale,
  calculateAsymmetricAreaTriScore,
  type TriItemMetrics,
  type TriSimulationAnswerInput,
  type TriCoherenceAlert,
  type TriAreaCode,
  type EnemTriAreaScale,
} from "@minuto-enem/shared";

export interface TriDiagnosticItemInput {
  questionId: string;
  area?: string | null;
  subject?: string | null;
  isCorrect: boolean;
  errorRate?: number | null;
  nationalAccuracyPct?: number | null;
  isAnnulled?: boolean | null;
  isCustom?: boolean | null;
  applicationType?: "REGULAR" | "PPL_REAPLICACAO" | "ESPECIAL" | "INEDITO" | string | null;
  sourceReference?: string | null;
}

/**
 * Versão do modelo/algoritmo TRI do Minuto ENEM. Incrementar a cada mudança de fórmula,
 * pesos ou escalas, atualizando os testes determinísticos (core.test.ts) no mesmo commit.
 */
export const TRI_MODEL_VERSION = "tri-3pl-minuto-enem@2026.12.1";

/**
 * Uma questão só pode ser rotulada como "calibrada pela TRI" quando vem de dado oficial do INEP.
 * Questões inéditas/autorais usam apenas estimativa pedagógica.
 */
export function isOfficiallyCalibrated(q: {
  applicationType?: string | null;
  calibrationStatus?: string | null;
  isCustom?: boolean | null;
  nationalAccuracyPct?: number | null;
  paramA?: number | null;
  paramB?: number | null;
  paramC?: number | null;
}): boolean {
  if (q.isCustom) return false;
  if (q.applicationType === "INEDITO") return false;
  if (q.calibrationStatus !== "OFFICIAL_INEP") return false;
  return [q.paramA, q.paramB, q.paramC].every(
    (parameter) => typeof parameter === "number" && Number.isFinite(parameter)
  );
}

export class TriService {
  /**
   * Calcula o peso dinâmico e os parâmetros psicométricos da questão
   * com base na coluna `errorRate` ou `nationalAccuracyPct` oficial dos microdados INEP.
   *
   * Na TRI do ENEM:
   * - Questões com menor taxa de erro (fáceis / Zona Verde) possuem maior peso de consistência basal.
   * - Questões com maior taxa de erro (difíceis) elevam o teto de proficiência, mas
   *   são ponderadas pela coerência pedagógica do aluno.
   */
  calculateQuestionWeight(
    errorRateInput: number | null | undefined,
    questionId?: string,
    nationalAccuracyPct?: number | null
  ): TriItemMetrics {
    const derivedErrorRate =
      typeof nationalAccuracyPct === "number" && !Number.isNaN(nationalAccuracyPct)
        ? 100 - nationalAccuracyPct
        : errorRateInput;

    // Fallback neutro (50%) caso alguma questão não tenha errorRate preenchido
    const clampedErrorRate = Math.min(
      Math.max(Number(derivedErrorRate ?? 50), 5),
      95
    );
    const successRate = Number((100 - clampedErrorRate).toFixed(2));

    // Parâmetro de dificuldade b (escala logit [-3, +3])
    const pError = clampedErrorRate / 100;
    const rawLogit = Math.log(pError / (1 - pError));
    const difficultyLogitB = Number(
      Math.max(Math.min(rawLogit, 3), -3).toFixed(4)
    );

    let difficultyTier: "EASY" | "MEDIUM" | "HARD" = "MEDIUM";
    if (clampedErrorRate < 45) {
      difficultyTier = "EASY";
    } else if (clampedErrorRate > 70) {
      difficultyTier = "HARD";
    }

    // Peso dinâmico: itens mais acessíveis têm maior peso estrutural na coerência (1.05 a 1.95)
    const dynamicWeight = Number((1 + (100 - clampedErrorRate) / 100).toFixed(4));

    // Pontuação base de referência na escala ENEM para o item
    const basePoints = Number((dynamicWeight * 25).toFixed(2));

    return {
      ...(questionId ? { questionId } : {}),
      errorRate: clampedErrorRate,
      successRate,
      difficultyTier,
      difficultyLogitB,
      dynamicWeight,
      basePoints,
    };
  }

  /**
   * Avalia uma lista de itens respondidos aplicando:
   * 1. Exclusão estrita de questões anuladas (`isAnnulled: true`).
   * 2. Assimetria real de teto/piso por área (ex.: 30/45 acertos valem ~769,2 em MT vs. ~600,6 em LC nos microdados 2025).
   * 3. Detecção de "Incoerência na Zona Verde" (`coherenceAlert`) quando o aluno erra questões
   *    de alta taxa de acerto nacional (Zona Verde <= 55% erro / >= 45% acerto) e acerta difíceis (> 70% erro).
   * 4. Transparência psicométrica explícita para questões inéditas (`applicationType: "INEDITO"` ou `isCustom: true`).
   */
  evaluateTriDiagnostic(rawItems: TriDiagnosticItemInput[]) {
    const annulledItems = rawItems.filter((item) => Boolean(item.isAnnulled));
    const validRawItems = rawItems.filter((item) => !item.isAnnulled);

    const uneditedCount = validRawItems.filter(
      (item) =>
        Boolean(item.isCustom) ||
        String(item.applicationType || "").toUpperCase() === "INEDITO"
    ).length;

    const isOfficialInepCalibration =
      validRawItems.length > 0 && uneditedCount === 0;

    const calibrationDisclaimer = isOfficialInepCalibration
      ? "Calibração psicométrica ancorada nas escalas TRI 3PL e nos Microdados Oficiais do INEP (2015–2025)."
      : "Estimativa Pedagógica: contém questão(ões) inédita(s) ou autoral(is); a nota exibida é uma estimativa pedagógica e não calibração TRI oficial do INEP.";

    const latestNationalAvg =
      ENEM_OFFICIAL_NATIONAL_AVERAGES_2021_2025[
        ENEM_OFFICIAL_NATIONAL_AVERAGES_2021_2025.length - 1
      ];

    if (validRawItems.length === 0) {
      const emptyAlert: TriCoherenceAlert = {
        detected: false,
        severity: "NONE",
        title: "Sem questões válidas para diagnóstico",
        message:
          annulledItems.length > 0
            ? "Todas as questões enviadas foram marcadas como anuladas e excluídas do cálculo da proficiência TRI."
            : "Responda questões válidas para gerar o diagnóstico de Zona Verde da TRI.",
        greenZoneTotal: 0,
        greenZoneCorrect: 0,
        greenZoneMissedCount: 0,
        greenZoneAccuracyPercent: 100,
        hardTotal: 0,
        hardCorrectCount: 0,
        estimatedPenaltyPoints: 0,
        sourceReference: TRI_SOURCE_BADGE,
      };

      return {
        triScore: 312.6,
        totalQuestions: 0,
        annulledExcludedCount: annulledItems.length,
        uneditedQuestionsCount: 0,
        isOfficialInepCalibration: false,
        calibrationDisclaimer,
        sourceReference: TRI_SOURCE_BADGE,
        correctAnswers: 0,
        rawAccuracyPercent: 0,
        pedagogicalCoherencePercent: 100,
        coherenceAlert: emptyAlert,
        nationalAverages2025: latestNationalAvg,
        nationalAveragesHistory: ENEM_OFFICIAL_NATIONAL_AVERAGES_2021_2025,
        byArea: {},
        items: [],
      };
    }

    // Ordena os itens válidos do mais fácil (menor errorRate) para o mais difícil (maior errorRate)
    const evaluatedItems = validRawItems
      .map((item) => {
        const metrics = this.calculateQuestionWeight(
          item.errorRate,
          item.questionId,
          item.nationalAccuracyPct
        );
        const areaCode = resolveTriAreaCode(item.area, item.subject);
        const areaScale = ENEM_TRI_AREA_SCALES[areaCode];

        return {
          questionId: item.questionId,
          area: item.area || areaScale.label,
          areaCode,
          subject: item.subject || areaScale.label,
          isCorrect: Boolean(item.isCorrect),
          isCustom: Boolean(item.isCustom),
          applicationType: item.applicationType || "REGULAR",
          sourceReference: item.sourceReference || TRI_SOURCE_BADGE,
          ...metrics,
        };
      })
      .sort((a, b) => a.errorRate - b.errorRate);

    // Zona Verde TRI: itens com taxa de erro <= 55% (taxa de acerto nacional >= 45%, calibrados abaixo de ~600 pts)
    const greenZoneItems = evaluatedItems.filter((i) => i.errorRate <= 55);
    const greenZoneTotal = greenZoneItems.length;
    const greenZoneCorrect = greenZoneItems.filter((i) => i.isCorrect).length;
    const greenZoneMissedCount = greenZoneTotal - greenZoneCorrect;
    const greenZoneAccuracyRatio =
      greenZoneTotal > 0 ? greenZoneCorrect / greenZoneTotal : 0.75;
    const greenZoneAccuracyPercent = Number(
      (greenZoneAccuracyRatio * 100).toFixed(1)
    );

    const hardItems = evaluatedItems.filter((i) => i.difficultyTier === "HARD");
    const hardTotal = hardItems.length;
    const hardCorrectCount = hardItems.filter((i) => i.isCorrect).length;

    // Detecção de Incoerência na Zona Verde: errou itens acessíveis da Zona Verde e acertou itens difíceis
    const incoherenceDetected =
      greenZoneTotal > 0 &&
      greenZoneMissedCount >= 1 &&
      hardCorrectCount >= 1 &&
      (greenZoneAccuracyRatio < 0.65 ||
        (greenZoneMissedCount >= 2 && hardCorrectCount >= 1));

    let weightedHitSum = 0;
    let unpenalizedWeightedHitSum = 0;
    let maxPossibleWeightedSum = 0;
    let coherencePenalties = 0;

    const areaGroups: Record<
      string,
      {
        areaCode: TriAreaCode;
        total: number;
        correct: number;
        wrong: number;
        weightedHitSum: number;
        unpenalizedWeightedHitSum: number;
        maxPossibleWeightedSum: number;
        greenMissed: number;
        hardHits: number;
      }
    > = {};

    const detailedBreakdown = evaluatedItems.map((item) => {
      maxPossibleWeightedSum += item.dynamicWeight;
      const areaKey = item.area;
      if (!areaGroups[areaKey]) {
        areaGroups[areaKey] = {
          areaCode: item.areaCode,
          total: 0,
          correct: 0,
          wrong: 0,
          weightedHitSum: 0,
          unpenalizedWeightedHitSum: 0,
          maxPossibleWeightedSum: 0,
          greenMissed: 0,
          hardHits: 0,
        };
      }

      const group = areaGroups[areaKey];
      group.total++;
      group.maxPossibleWeightedSum += item.dynamicWeight;

      if (!item.isCorrect) {
        group.wrong++;
        if (item.errorRate <= 55) {
          group.greenMissed++;
        }
        return {
          ...item,
          coherenceFactor: 1,
          effectiveWeightEarned: 0,
        };
      }

      group.correct++;
      unpenalizedWeightedHitSum += item.dynamicWeight;
      group.unpenalizedWeightedHitSum += item.dynamicWeight;

      let coherenceFactor = 1.0;
      if (item.difficultyTier === "HARD") {
        group.hardHits++;
        if (incoherenceDetected) {
          coherenceFactor = Number(
            Math.max(0.38, Math.min(0.85, 0.38 + greenZoneAccuracyRatio * 0.5)).toFixed(2)
          );
          coherencePenalties++;
        }
      }

      const effectiveWeightEarned = Number(
        (item.dynamicWeight * coherenceFactor).toFixed(4)
      );
      weightedHitSum += effectiveWeightEarned;
      group.weightedHitSum += effectiveWeightEarned;

      return {
        ...item,
        coherenceFactor,
        effectiveWeightEarned,
      };
    });

    const rawCorrectCount = detailedBreakdown.filter((i) => i.isCorrect).length;
    const rawAccuracyRatio = rawCorrectCount / detailedBreakdown.length;
    const rawAccuracyPercent = Number((rawAccuracyRatio * 100).toFixed(1));

    const byArea: Record<
      string,
      {
        areaCode: TriAreaCode;
        total: number;
        correct: number;
        wrong: number;
        accuracyPercent: number;
        triEstimate: number;
        unpenalizedTriEstimate: number;
        nationalAverage2025: number;
        diffFromNationalAverage: number;
        scaleCeiling2025: number;
        scaleFloor2025: number;
      }
    > = {};

    let weightedAreaScoreSum = 0;
    let unpenalizedAreaScoreSum = 0;

    for (const [areaName, data] of Object.entries(areaGroups)) {
      const scale = ENEM_TRI_AREA_SCALES[data.areaCode];
      const areaRawRatio = data.correct / Math.max(data.total, 1);
      const areaWeightedRatio =
        data.maxPossibleWeightedSum > 0
          ? data.weightedHitSum / data.maxPossibleWeightedSum
          : 0;
      const areaUnpenalizedWeightedRatio =
        data.maxPossibleWeightedSum > 0
          ? data.unpenalizedWeightedHitSum / data.maxPossibleWeightedSum
          : 0;

      // Combina a taxa de acertos com a retenção de coerência ponderada
      // Quando não há penalidade na Zona Verde (coerência plena), preserva a âncora empírica exata (30/45 -> 769,2 MT e 600,6 LC)
      const areaCoherenceRetention =
        areaUnpenalizedWeightedRatio > 0
          ? areaWeightedRatio / areaUnpenalizedWeightedRatio
          : 1.0;

      // Se o aluno errou itens da Zona Verde e acertou difíceis, aplica o redutor psicométrico proporcional
      const greenPenaltyMultiplier =
        data.greenMissed > 0 && data.hardHits > 0
          ? Math.max(
              0.72,
              areaCoherenceRetention *
                (1 - Math.min(0.22, (data.greenMissed / Math.max(data.total, 1)) * 0.45))
            )
          : 1.0;

      const unpenalizedAreaTri = calculateAsymmetricAreaTriScore(
        data.areaCode,
        areaRawRatio,
        1.0
      );
      const penalizedAreaTri = calculateAsymmetricAreaTriScore(
        data.areaCode,
        areaRawRatio,
        greenPenaltyMultiplier
      );

      byArea[areaName] = {
        areaCode: data.areaCode,
        total: data.total,
        correct: data.correct,
        wrong: data.wrong,
        accuracyPercent: Number((areaRawRatio * 100).toFixed(1)),
        triEstimate: penalizedAreaTri,
        unpenalizedTriEstimate: unpenalizedAreaTri,
        nationalAverage2025: scale.nationalAvg2025,
        diffFromNationalAverage: Number(
          (penalizedAreaTri - scale.nationalAvg2025).toFixed(1)
        ),
        scaleCeiling2025: scale.ceiling2025,
        scaleFloor2025: scale.floor2025,
      };

      weightedAreaScoreSum += penalizedAreaTri * data.total;
      unpenalizedAreaScoreSum += unpenalizedAreaTri * data.total;
    }

    const triScore = Number(
      (weightedAreaScoreSum / detailedBreakdown.length).toFixed(1)
    );
    const unpenalizedTriScore = Number(
      (unpenalizedAreaScoreSum / detailedBreakdown.length).toFixed(1)
    );
    const estimatedPenaltyPoints = incoherenceDetected
      ? Number(Math.max(8, unpenalizedTriScore - triScore).toFixed(1))
      : 0;

    const severity: "NONE" | "WARNING" | "CRITICAL" = !incoherenceDetected
      ? "NONE"
      : greenZoneAccuracyRatio < 0.45 && hardCorrectCount >= 2
        ? "CRITICAL"
        : "WARNING";

    const coherenceAlert: TriCoherenceAlert = incoherenceDetected
      ? {
          detected: true,
          severity,
          title:
            severity === "CRITICAL"
              ? "Alerta Crítico: Incoerência na Zona Verde TRI"
              : "Atenção: Incoerência na Zona Verde Detectada",
          message: `Você acertou ${hardCorrectCount} questão(ões) difícil(eis), mas errou ${greenZoneMissedCount} de ${greenZoneTotal} questão(ões) de alta taxa de acerto nacional (Zona Verde < 600 pts). No modelo TRI 3PL do INEP, esse padrão sinaliza provável acerto casual (parâmetro c), reduzindo sua nota estimada em ~${estimatedPenaltyPoints} pts.`,
          greenZoneTotal,
          greenZoneCorrect,
          greenZoneMissedCount,
          greenZoneAccuracyPercent,
          hardTotal,
          hardCorrectCount,
          estimatedPenaltyPoints,
          sourceReference: TRI_SOURCE_BADGE,
        }
      : {
          detected: false,
          severity: "NONE",
          title: "Zona Verde Blindada (Alta Coerência TRI)",
          message: `Padrão consistente: ${greenZoneCorrect}/${greenZoneTotal} acertos na Zona Verde (${greenZoneAccuracyPercent}%). Seus acertos em itens médios e difíceis foram integralmente valorizados sem desconto por chute casual.`,
          greenZoneTotal,
          greenZoneCorrect,
          greenZoneMissedCount,
          greenZoneAccuracyPercent,
          hardTotal,
          hardCorrectCount,
          estimatedPenaltyPoints: 0,
          sourceReference: TRI_SOURCE_BADGE,
        };

    const pedagogicalCoherencePercent = Number(
      (
        ((detailedBreakdown.length - coherencePenalties) /
          detailedBreakdown.length) *
        100
      ).toFixed(1)
    );

    return {
      triScore,
      unpenalizedTriScore,
      totalQuestions: detailedBreakdown.length,
      annulledExcludedCount: annulledItems.length,
      uneditedQuestionsCount: uneditedCount,
      isOfficialInepCalibration,
      calibrationDisclaimer,
      sourceReference: TRI_SOURCE_BADGE,
      correctAnswers: rawCorrectCount,
      rawAccuracyPercent,
      pedagogicalCoherencePercent,
      coherenceAlert,
      nationalAverages2025: latestNationalAvg,
      nationalAveragesHistory: ENEM_OFFICIAL_NATIONAL_AVERAGES_2021_2025,
      byArea,
      items: detailedBreakdown,
    };
  }

  /**
   * Simula a nota TRI (escala oficial assimétrica do ENEM por área) para uma bateria de respostas,
   * aplicando exclusão de questões anuladas e diagnóstico de coerência na Zona Verde.
   */
  async simulateTriScore(answers: TriSimulationAnswerInput[]) {
    if (!Array.isArray(answers) || answers.length === 0) {
      throw new AppError(
        "Envie ao menos uma resposta para calcular a simulação TRI.",
        400
      );
    }

    const questionIds = answers.map((a) => a.questionId);
    const questions = await prisma.question.findMany({
      where: { id: { in: questionIds } },
      select: {
        id: true,
        errorRate: true,
        nationalAccuracyPct: true,
        isAnnulled: true,
        isCustom: true,
        applicationType: true,
        sourceReference: true,
        correctAnswer: true,
        area: true,
        subject: true,
      },
    });

    if (questions.length === 0) {
      throw new AppError(
        "Nenhuma questão válida encontrada para os IDs informados.",
        404
      );
    }

    const questionMap = new Map(questions.map((q) => [q.id, q]));

    const diagnosticInputs: TriDiagnosticItemInput[] = answers
      .map((ans) => {
        const q = questionMap.get(ans.questionId);
        if (!q) return null;

        const isCorrect =
          typeof ans.isCorrect === "boolean"
            ? ans.isCorrect
            : Number(ans.selectedAnswer) === q.correctAnswer;

        return {
          questionId: q.id,
          area: q.area,
          subject: q.subject,
          isCorrect,
          errorRate: q.errorRate,
          nationalAccuracyPct: q.nationalAccuracyPct,
          isAnnulled: q.isAnnulled,
          isCustom: q.isCustom,
          applicationType: q.applicationType,
          sourceReference: q.sourceReference,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return this.evaluateTriDiagnostic(diagnosticInputs);
  }

  /**
   * Calcula a proficiência real do aluno (escala TRI assimétrica por área do ENEM)
   * baseada no histórico acumulado de resoluções salvas no banco (`QuestionAttempt`).
   */
  async calculateStudentProficiency(userId: string) {
    if (!userId) {
      throw new AppError("O ID do usuário é obrigatório.", 400);
    }

    const attempts = await prisma.questionAttempt.findMany({
      where: { userId },
      include: {
        question: {
          select: {
            id: true,
            errorRate: true,
            nationalAccuracyPct: true,
            isAnnulled: true,
            isCustom: true,
            applicationType: true,
            sourceReference: true,
            correctAnswer: true,
            area: true,
            subject: true,
            difficulty: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    if (attempts.length === 0) {
      const emptyDiag = this.evaluateTriDiagnostic([]);
      return {
        ...emptyDiag,
        triScore: 350.0,
        byArea: {
          "Ciências Humanas": {
            total: 0,
            correct: 0,
            wrong: 0,
            accuracyPercent: 0,
            triEstimate: 350.0,
          },
          "Ciências da Natureza": {
            total: 0,
            correct: 0,
            wrong: 0,
            accuracyPercent: 0,
            triEstimate: 350.0,
          },
          Matemática: {
            total: 0,
            correct: 0,
            wrong: 0,
            accuracyPercent: 0,
            triEstimate: 350.0,
          },
          "Linguagens e Códigos": {
            total: 0,
            correct: 0,
            wrong: 0,
            accuracyPercent: 0,
            triEstimate: 350.0,
          },
        },
      };
    }

    const diagnosticInputs: TriDiagnosticItemInput[] = attempts.map((att) => ({
      questionId: att.question.id,
      area: att.question.area,
      subject: att.question.subject,
      isCorrect: att.isCorrect,
      errorRate: att.question.errorRate,
      nationalAccuracyPct: att.question.nationalAccuracyPct,
      isAnnulled: att.question.isAnnulled,
      isCustom: att.question.isCustom,
      applicationType: att.question.applicationType,
      sourceReference: att.question.sourceReference,
    }));

    return this.evaluateTriDiagnostic(diagnosticInputs);
  }
}

export const triService = new TriService();
