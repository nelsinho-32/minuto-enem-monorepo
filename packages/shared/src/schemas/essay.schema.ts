import { z } from "zod";

export const EssayStatusValues = ["PENDING", "CORRECTED"] as const;
export const EssayStatusSchema = z.enum(EssayStatusValues);
export type EssayStatus = z.infer<typeof EssayStatusSchema>;

export const CompetencyLevelValues = [0, 40, 80, 120, 160, 200] as const;
export const CompetencyLevelSchema = z.union([
  z.literal(0),
  z.literal(40),
  z.literal(80),
  z.literal(120),
  z.literal(160),
  z.literal(200),
]);

export const CompetencyScoreSchema = z
  .number()
  .int()
  .min(0, "A nota da competência deve ser no mínimo 0.")
  .max(200, "A nota da competência deve ser no máximo 200.");

export const EssayAnnotationSchema = z.object({
  id: z.string().min(1),
  xPercent: z.number().min(0).max(100),
  yPercent: z.number().min(0).max(100),
  competency: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().min(1).max(300),
});

export type EssayAnnotation = z.infer<typeof EssayAnnotationSchema>;

// ============================================================================
// ENTIDADE DE SUBMISSÃO DE REDAÇÃO (EssaySubmission)
// ============================================================================
export const EssaySubmissionSchema = z.object({
  id: z.string().min(1),
  taskId: z.string().min(1, "O ID da tarefa é obrigatório."),
  studentId: z.string().min(1, "O ID do aluno é obrigatório."),
  imageUrl: z.string().min(1, "A URL da imagem da redação é obrigatória."),
  status: EssayStatusSchema.default("PENDING"),
  competency1: CompetencyScoreSchema.nullable().optional(),
  competency2: CompetencyScoreSchema.nullable().optional(),
  competency3: CompetencyScoreSchema.nullable().optional(),
  competency4: CompetencyScoreSchema.nullable().optional(),
  competency5: CompetencyScoreSchema.nullable().optional(),
  finalScore: z.number().int().min(0).max(1000).nullable().optional(),
  generalFeedback: z.string().nullable().optional(),
  annotations: z.array(EssayAnnotationSchema).nullable().optional(),
  aiStatus: z.enum(["IDLE", "PROCESSING", "COMPLETED", "ERROR"]).nullable().optional(),
  aiDraftFeedback: z.record(z.string(), z.unknown()).nullable().optional(),
  aiGradedAt: z.union([z.coerce.date(), z.string()]).nullable().optional(),
  correctedById: z.string().nullable().optional(),
  correctedAt: z.union([z.coerce.date(), z.string()]).nullable().optional(),
  submittedAt: z.union([z.coerce.date(), z.string()]).optional(),
  createdAt: z.union([z.coerce.date(), z.string()]).optional(),
  updatedAt: z.union([z.coerce.date(), z.string()]).optional(),
  student: z
    .object({
      id: z.string(),
      name: z.string(),
      email: z.string(),
    })
    .optional(),
  task: z
    .object({
      id: z.string(),
      title: z.string(),
      topic: z.string(),
      description: z.string().nullable().optional(),
      dueDate: z.union([z.coerce.date(), z.string()]).nullable().optional(),
    })
    .optional(),
});

export type EssaySubmission = z.infer<typeof EssaySubmissionSchema>;

// ============================================================================
// DTOs DE ENTRADA (Input Schemas)
// ============================================================================
export const SubmitEssayInputSchema = z.object({
  taskId: z.string().min(1, "O ID da tarefa (taskId) é obrigatório."),
  imageUrl: z.string().min(1, "A URL da imagem é obrigatória."),
});

export type SubmitEssayInput = z.infer<typeof SubmitEssayInputSchema>;

export const GradeEssayInputSchema = z.object({
  competency1: z.coerce.number().int().min(0).max(200),
  competency2: z.coerce.number().int().min(0).max(200),
  competency3: z.coerce.number().int().min(0).max(200),
  competency4: z.coerce.number().int().min(0).max(200),
  competency5: z.coerce.number().int().min(0).max(200),
  generalFeedback: z
    .string()
    .trim()
    .min(5, "Os comentários do professor devem ter pelo menos 5 caracteres."),
  annotations: z.array(EssayAnnotationSchema).optional(),
});

export type GradeEssayInput = z.infer<typeof GradeEssayInputSchema>;

// Definição das 5 competências do ENEM para exibição estruturada (Cartilha do Participante INEP 2026)
export const ENEM_COMPETENCIES = [
  {
    index: 1,
    key: "competency1" as const,
    name: "Competência 1",
    title: "Norma-Padrão e Estrutura Sintática",
    description:
      "Demonstrar domínio da modalidade escrita formal da língua portuguesa (nota 200 exige estrutura sintática excelente com no máximo 1 falha e até 2 desvios gramaticais não reincidentes — Cartilha INEP 2026).",
  },
  {
    index: 2,
    key: "competency2" as const,
    name: "Competência 2",
    title: "Compreensão do Tema, Tipo Textual e Repertório Produtivo",
    description:
      "Compreender a proposta e aplicar conceitos de várias áreas com repertório legitimado, pertinente e produtivo. Alerta Cartilha 2026: 'repertório de bolso' desarticulado trava a nota em até 120 pts; tangenciamento trava C2, C3 e C5 em 40 pts.",
  },
  {
    index: 3,
    key: "competency3" as const,
    name: "Competência 3",
    title: "Projeto de Texto, Argumentação e Autoria",
    description:
      "Selecionar, relacionar, organizar e interpretar informações, fatos, opiniões e argumentos em defesa consistente de um ponto de vista, sem saltos lógicos nem lacunas explicativas.",
  },
  {
    index: 4,
    key: "competency4" as const,
    name: "Competência 4",
    title: "Coesão e Operadores Argumentativos",
    description:
      "Demonstrar conhecimento dos mecanismos linguísticos necessários para a construção da argumentação (operadores inter e intraparágrafos diversificados e sem repetições viciosas).",
  },
  {
    index: 5,
    key: "competency5" as const,
    name: "Competência 5",
    title: "Proposta de Intervenção e Direitos Humanos",
    description:
      "Elaborar proposta de intervenção concreta (distinguindo Propor de apenas Constatar — Cartilha 2026) com os 5 elementos obrigatórios: Agente, Ação, Meio/Modo, Efeito e Detalhamento, respeitando os direitos humanos.",
  },
] as const;
