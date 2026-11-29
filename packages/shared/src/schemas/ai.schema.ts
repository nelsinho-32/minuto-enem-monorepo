import { z } from "zod";

// ============================================================================
// 1. PRÉ-CORREÇÃO ESTRUTURADA DE REDAÇÃO DO ENEM
// ============================================================================

/**
 * Nota oficial de competência do ENEM: 0 a 200 pontos, obrigatoriamente múltipla de 40.
 */
export const EnemCompetencyScoreSchema = z
  .number()
  .int("A nota da competência deve ser um número inteiro.")
  .min(0, "A nota mínima da competência é 0.")
  .max(200, "A nota máxima da competência é 200.")
  .refine((val) => val % 40 === 0, {
    message: "A nota de cada competência do ENEM deve ser múltipla de 40 (0, 40, 80, 120, 160 ou 200).",
  });

export const EnemCompetencyFeedbackSchema = z.object({
  c1: z.string().trim().min(5, "O feedback da Competência 1 é obrigatório."),
  c2: z.string().trim().min(5, "O feedback da Competência 2 é obrigatório."),
  c3: z.string().trim().min(5, "O feedback da Competência 3 é obrigatório."),
  c4: z.string().trim().min(5, "O feedback da Competência 4 é obrigatório."),
  c5: z.string().trim().min(5, "O feedback da Competência 5 é obrigatório."),
});

export const EnemEssayPreGradingSchema = z
  .object({
    c1: EnemCompetencyScoreSchema,
    c2: EnemCompetencyScoreSchema,
    c3: EnemCompetencyScoreSchema,
    c4: EnemCompetencyScoreSchema,
    c5: EnemCompetencyScoreSchema,
    notaTotal: z
      .number()
      .int()
      .min(0, "A nota total mínima é 0.")
      .max(1000, "A nota total máxima é 1000.")
      .refine((val) => val % 40 === 0, {
        message: "A nota total deve ser múltipla de 40.",
      }),
    feedbackPorCompetencia: EnemCompetencyFeedbackSchema,
    pontosFortes: z
      .array(z.string().trim().min(3))
      .min(1, "Informe pelo menos um ponto forte da redação."),
    pontosAMelhorar: z
      .array(z.string().trim().min(3))
      .min(1, "Informe pelo menos um ponto a melhorar na redação."),
  })
  .refine((data) => data.c1 + data.c2 + data.c3 + data.c4 + data.c5 === data.notaTotal, {
    message: "A notaTotal deve corresponder exatamente à soma de c1 + c2 + c3 + c4 + c5.",
    path: ["notaTotal"],
  });

export type EnemCompetencyScore = z.infer<typeof EnemCompetencyScoreSchema>;
export type EnemCompetencyFeedback = z.infer<typeof EnemCompetencyFeedbackSchema>;
export type EnemEssayPreGrading = z.infer<typeof EnemEssayPreGradingSchema>;

/**
 * Payload completo retornado pelo pipeline de 3 etapas do Agente de Pré-Correção (HITL):
 * - Etapa 1: transcribedText (extração OCR fiel da folha manuscrita)
 * - Etapa 2: c1..c5, notaTotal, feedbackPorCompetencia, pontosFortes, pontosAMelhorar
 * - Etapa 3: synthesizedFeedback (comentário pedagógico consolidado sugerido ao professor)
 */
export const EnemEssayAiDraftSchema = z.object({
  c1: EnemCompetencyScoreSchema,
  c2: EnemCompetencyScoreSchema,
  c3: EnemCompetencyScoreSchema,
  c4: EnemCompetencyScoreSchema,
  c5: EnemCompetencyScoreSchema,
  notaTotal: z.number().int().min(0).max(1000),
  feedbackPorCompetencia: EnemCompetencyFeedbackSchema,
  pontosFortes: z.array(z.string().trim().min(1)).min(1),
  pontosAMelhorar: z.array(z.string().trim().min(1)).min(1),
  transcribedText: z.string().optional().default(""),
  synthesizedFeedback: z.string().trim().min(5),
});

export type EnemEssayAiDraft = z.infer<typeof EnemEssayAiDraftSchema>;

// ============================================================================
// 2. AGENTE TUTOR DO ALUNO (REQUEST / RESPONSE)
// ============================================================================

export const TutorHistoryMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(4000),
});

export const StudentTutorRequestSchema = z.object({
  message: z
    .string()
    .trim()
    .min(2, "Digite uma dúvida ou pergunta para o Agente Tutor.")
    .max(3000, "A pergunta excede o limite de 3000 caracteres."),
  subject: z.string().trim().min(1).max(120).optional(),
  topic: z.string().trim().min(1).max(160).optional(),
  questionId: z.string().trim().min(1).optional(),
  targetCourse: z.string().trim().min(1).max(160).optional(),
  stillSolving: z.boolean().optional().default(false),
  history: z.array(TutorHistoryMessageSchema).max(20).optional().default([]),
});

export const StudentTutorResponseSchema = z.object({
  answer: z.string().trim().min(1, "A resposta do tutor não pode ser vazia."),
  stepByStep: z.array(z.string().trim().min(1)).default([]),
  keyConcepts: z.array(z.string().trim().min(1)).default([]),
  suggestedTopicsToReview: z.array(z.string().trim().min(1)).default([]),
  followUpQuestions: z.array(z.string().trim().min(1)).default([]),
  toolsUsed: z.array(z.string().trim().min(1)).default([]),
  toolLabels: z.array(z.string().trim().min(1)).default([]),
});

export type TutorHistoryMessage = z.infer<typeof TutorHistoryMessageSchema>;
export type StudentTutorRequest = z.infer<typeof StudentTutorRequestSchema>;
export type StudentTutorResponse = z.infer<typeof StudentTutorResponseSchema>;

// ============================================================================
// 3. AGENTE ANALISTA DE TURMA (REQUEST / RESPONSE)
// ============================================================================

export const ClassroomAnalystRequestSchema = z.object({
  classroomId: z.string().trim().min(1, "O ID da turma (classroomId) é obrigatório."),
  periodDays: z.coerce.number().int().min(7).max(365).optional().default(30),
  focusArea: z.string().trim().min(1).max(120).optional(),
  customQuestion: z.string().trim().min(3).max(1500).optional(),
});

export const ClassroomCriticalTopicInsightSchema = z.object({
  subject: z.string().trim().min(1),
  topic: z.string().trim().min(1),
  accuracyPercent: z.number().min(0).max(100),
  recommendation: z.string().trim().min(1),
});

export const ClassroomActionPlanItemSchema = z.object({
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  priority: z.enum(["HIGH", "MEDIUM", "LOW"]),
});

export const ClassroomAnalystResponseSchema = z.object({
  summary: z.string().trim().min(1, "O resumo analítico da turma é obrigatório."),
  overallHealthStatus: z.enum(["CRITICAL", "WARNING", "GOOD", "EXCELLENT"]),
  criticalTopics: z.array(ClassroomCriticalTopicInsightSchema).default([]),
  atRiskStudentsCount: z.number().int().min(0).default(0),
  actionPlan: z.array(ClassroomActionPlanItemSchema).default([]),
  pedagogicalInsights: z.array(z.string().trim().min(1)).default([]),
});

export type ClassroomAnalystRequest = z.infer<typeof ClassroomAnalystRequestSchema>;
export type ClassroomCriticalTopicInsight = z.infer<typeof ClassroomCriticalTopicInsightSchema>;
export type ClassroomActionPlanItem = z.infer<typeof ClassroomActionPlanItemSchema>;
export type ClassroomAnalystResponse = z.infer<typeof ClassroomAnalystResponseSchema>;

/**
 * Schema estruturado de Intervenção Pedagógica da Turma (generateClassroomIntervention)
 */
export const ClassroomBottleneckSchema = z.object({
  subject: z.string().trim().min(1),
  topic: z.string().trim().min(1),
  errorRatePercent: z.number().min(0).max(100),
  accuracyPercent: z.number().min(0).max(100),
  pedagogicalRecommendation: z.string().trim().min(1),
});

export const ClassroomAtRiskStudentSchema = z.object({
  studentId: z.string().min(1),
  name: z.string().min(1),
  email: z.string().min(1),
  accuracyPercent: z.number().min(0).max(100).nullable(),
  currentStreak: z.number().int().min(0),
  daysInactive: z.number().int().min(0).nullable(),
  riskLevel: z.enum(["HIGH", "MEDIUM"]),
  reasons: z.array(z.string().min(1)).default([]),
});

export const SuggestedInterventionQuestionSchema = z.object({
  id: z.string().min(1),
  year: z.number().int().optional(),
  subject: z.string().min(1),
  topic: z.string().min(1),
  difficulty: z.string().optional(),
  errorRate: z.number().nullable().optional(),
  text: z.string().min(1),
});

export const ClassroomInterventionResponseSchema = z.object({
  classroomId: z.string().min(1),
  classroomName: z.string().min(1),
  subject: z.string().min(1),
  overallHealthStatus: z.enum(["CRITICAL", "WARNING", "GOOD", "EXCELLENT"]),
  executiveSummary: z.string().trim().min(5),
  topBottlenecks: z.array(ClassroomBottleneckSchema).max(3).default([]),
  atRiskStudents: z.array(ClassroomAtRiskStudentSchema).default([]),
  suggestedTaskDraft: z.object({
    suggestedTitle: z.string().trim().min(3),
    suggestedSubject: z.string().trim().min(1),
    suggestedTopic: z.string().trim().min(1),
    dueDateDays: z.number().int().min(1).max(60).default(7),
    questionIds: z.array(z.string().min(1)).default([]),
    questions: z.array(SuggestedInterventionQuestionSchema).default([]),
  }),
  toolsUsed: z.array(z.string()).default([]),
});

export type ClassroomBottleneck = z.infer<typeof ClassroomBottleneckSchema>;
export type ClassroomAtRiskStudent = z.infer<typeof ClassroomAtRiskStudentSchema>;
export type SuggestedInterventionQuestion = z.infer<typeof SuggestedInterventionQuestionSchema>;
export type ClassroomInterventionResponse = z.infer<typeof ClassroomInterventionResponseSchema>;

/**
 * Schema estruturado de Resumo Semanal da Escola (generateSchoolWeeklyDigest)
 */
export const SchoolWeeklyDigestResponseSchema = z.object({
  schoolId: z.string().min(1),
  schoolName: z.string().min(1),
  generatedAt: z.string().min(1),
  weeklyExecutiveSummary: z.string().trim().min(5),
  highlights: z.array(z.string().trim().min(1)).default([]),
  attentionPoints: z.array(z.string().trim().min(1)).default([]),
  metrics: z.object({
    activeClassrooms: z.number().int().min(0),
    totalStudents: z.number().int().min(0),
    weeklyAttempts: z.number().int().min(0),
    averageAccuracyPercent: z.number().min(0).max(100),
    atRiskStudentsCount: z.number().int().min(0),
  }),
  announcementDraft: z.object({
    title: z.string().trim().min(3),
    content: z.string().trim().min(10),
    targetAudience: z.enum(["ALL", "TEACHERS_ONLY"]).default("ALL"),
  }),
});

export type SchoolWeeklyDigestResponse = z.infer<typeof SchoolWeeklyDigestResponseSchema>;

// ============================================================================
// 4. LOG DE EXECUÇÃO DE IA & FINOPS / COTAS POR ESCOLA
// ============================================================================

export const AiExecutionStatusSchema = z.enum(["SUCCESS", "ERROR"]);
export type AiExecutionStatusType = z.infer<typeof AiExecutionStatusSchema>;

export const AiPlanTierSchema = z.enum(["ESSENTIAL", "PRO"]);
export type AiPlanTierType = z.infer<typeof AiPlanTierSchema>;

export const UpdateSchoolAiQuotaSchema = z.object({
  aiPlanTier: AiPlanTierSchema.optional(),
  monthlyEssayPregradeLimit: z.coerce.number().int().min(0).max(1_000_000).optional(),
  monthlyTutorCallsLimit: z.coerce.number().int().min(0).max(5_000_000).optional(),
  monthlyAnalystCallsLimit: z.coerce.number().int().min(0).max(500_000).optional(),
  monthlyTokenBudget: z.coerce.number().int().min(0).max(1_000_000_000).optional(),
});

export type UpdateSchoolAiQuotaInput = z.infer<typeof UpdateSchoolAiQuotaSchema>;

export interface AiQuotaBucketMetric {
  used: number;
  limit: number;
  usagePercent: number;
  isNearLimit: boolean;
  isExhausted: boolean;
}

export interface AiAgentUsageBreakdown {
  agentName: string;
  category: "ESSAY_PREGRADE" | "TUTOR" | "ANALYST";
  totalCalls: number;
  successCalls: number;
  errorCalls: number;
  errorRatePercent: number;
  avgLatencyMs: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  estimatedCostBrl: number;
}

export interface SchoolAiUsageResponse {
  schoolId: string;
  schoolName: string;
  aiPlanTier: AiPlanTierType;
  periodMonth: string; // YYYY-MM
  hasWarning80Percent: boolean;
  isAnyQuotaExhausted: boolean;
  alerts: string[];
  quotas: {
    essayPregrade: AiQuotaBucketMetric;
    tutorCalls: AiQuotaBucketMetric;
    analystCalls: AiQuotaBucketMetric;
    tokenBudget: AiQuotaBucketMetric;
  };
  totals: {
    totalCalls: number;
    successCalls: number;
    errorCalls: number;
    errorRatePercent: number;
    avgLatencyMs: number;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
    estimatedCostBrl: number;
  };
  byAgent: AiAgentUsageBreakdown[];
}

export interface AdminSchoolAiRankingItem {
  schoolId: string;
  schoolName: string;
  schoolCode: string;
  isActive: boolean;
  aiPlanTier: AiPlanTierType;
  totalCalls: number;
  errorRatePercent: number;
  avgLatencyMs: number;
  totalTokens: number;
  monthlyTokenBudget: number;
  tokenBudgetPercent: number;
  essayPregradeUsed: number;
  monthlyEssayPregradeLimit: number;
  tutorCallsUsed: number;
  monthlyTutorCallsLimit: number;
  analystCallsUsed: number;
  monthlyAnalystCallsLimit: number;
  hasWarning80Percent: boolean;
  isExhausted: boolean;
  estimatedCostUsd: number;
  estimatedCostBrl: number;
}

export interface AdminAiUsageOverviewResponse {
  periodMonth: string;
  usdToBrlRate: number;
  summary: {
    totalSchools: number;
    schoolsNearOrOverLimit: number;
    totalCallsMonth: number;
    totalTokensMonth: number;
    totalEstimatedCostUsd: number;
    totalEstimatedCostBrl: number;
    b2cCallsMonth: number;
    b2cTotalTokensMonth: number;
    b2cEstimatedCostUsd: number;
    b2cEstimatedCostBrl: number;
  };
  schoolsRanking: AdminSchoolAiRankingItem[];
}
