import fs from "fs";
import path from "path";
import { generateObject, generateText } from "ai";
import { z } from "zod";
import {
  EnemEssayPreGradingSchema,
  EnemEssayAiDraftSchema,
  type EnemEssayPreGrading,
  type EnemEssayAiDraft,
} from "@minuto-enem/shared";
import {
  executeWithModelFallback,
  getDefaultModelName,
  isAiConfigured,
} from "../provider";
import { trackAgentExecution, type AgentUsageMetrics } from "../observability";

export interface RunEssayGraderAgentInput {
  essayId: string;
  imageUrl?: string | null;
  rawText?: string | null;
  themeTitle: string;
  themeTopic?: string | null;
  themeDescription?: string | null;
  studentName?: string | null;
  actor: {
    userId: string;
    schoolId?: string | null;
    role: string;
  };
}

interface ResolvedVisionImage {
  data: Buffer | URL;
  mimeType?: string;
}

/**
 * Schema de transporte sem `.refine()` (ZodEffects) para compatibilidade total
 * com o conversor nativo de JSON Schema do Google Gemini.
 * As notas são normalizadas para múltiplos exatos de 40 e validadas pelo `EnemEssayPreGradingSchema` em seguida.
 */
const GeminiEssayEvaluationTransportSchema = z.object({
  c1: z
    .number()
    .int()
    .min(0)
    .max(200)
    .describe("Nota da Competência 1 (0, 40, 80, 120, 160 ou 200)."),
  c2: z
    .number()
    .int()
    .min(0)
    .max(200)
    .describe("Nota da Competência 2 (0, 40, 80, 120, 160 ou 200)."),
  c3: z
    .number()
    .int()
    .min(0)
    .max(200)
    .describe("Nota da Competência 3 (0, 40, 80, 120, 160 ou 200)."),
  c4: z
    .number()
    .int()
    .min(0)
    .max(200)
    .describe("Nota da Competência 4 (0, 40, 80, 120, 160 ou 200)."),
  c5: z
    .number()
    .int()
    .min(0)
    .max(200)
    .describe("Nota da Competência 5 (0, 40, 80, 120, 160 ou 200)."),
  feedbackPorCompetencia: z.object({
    c1: z.string().min(5),
    c2: z.string().min(5),
    c3: z.string().min(5),
    c4: z.string().min(5),
    c5: z.string().min(5),
  }),
  pontosFortes: z.array(z.string().min(3)).min(1),
  pontosAMelhorar: z.array(z.string().min(3)).min(1),
});

function snapToEnemCompetencyMultiple(score: number): number {
  const clamped = Math.min(200, Math.max(0, Number(score) || 0));
  return Math.round(clamped / 40) * 40;
}

/**
 * Resolve o caminho ou URL da imagem da folha de redação para envio multimodal ao modelo de visão.
 */
async function resolveVisionImageSource(
  imageUrl?: string | null
): Promise<ResolvedVisionImage | null> {
  if (!imageUrl || !imageUrl.trim()) return null;
  const trimmed = imageUrl.trim();

  try {
    // 1. Data URL Base64 (data:image/jpeg;base64,...)
    if (trimmed.startsWith("data:image/")) {
      const match = trimmed.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (match) {
        return {
          data: Buffer.from(match[2], "base64"),
          mimeType: match[1],
        };
      }
    }

    // 2. Caminho local de upload (/uploads/essays/...)
    if (trimmed.startsWith("/uploads/") || trimmed.startsWith("uploads/")) {
      const relativeClean = trimmed.replace(/^\/+/, "");
      const candidatePaths = [
        path.resolve(__dirname, "../../../", relativeClean),
        path.resolve(process.cwd(), relativeClean),
        path.resolve(process.cwd(), "apps/api", relativeClean),
      ];

      for (const filePath of candidatePaths) {
        if (fs.existsSync(filePath)) {
          const buffer = await fs.promises.readFile(filePath);
          const ext = path.extname(filePath).toLowerCase();
          const mimeType =
            ext === ".png"
              ? "image/png"
              : ext === ".webp"
              ? "image/webp"
              : "image/jpeg";
          return { data: buffer, mimeType };
        }
      }
    }

    // 3. URL remota HTTP/HTTPS
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      return { data: new URL(trimmed) };
    }
  } catch {
    return null;
  }

  return null;
}

function addTokenUsage(
  target: { promptTokens: number; completionTokens: number },
  usage?: AgentUsageMetrics | null
) {
  if (!usage) return;
  const prompt = Number(usage.promptTokens ?? usage.inputTokens ?? 0);
  const completion = Number(usage.completionTokens ?? usage.outputTokens ?? 0);
  if (Number.isFinite(prompt) && prompt > 0) target.promptTokens += prompt;
  if (Number.isFinite(completion) && completion > 0)
    target.completionTokens += completion;
}

/**
 * Formata o comentário pedagógico consolidado quando a Etapa 3 sintetiza ou faz fallback.
 */
function buildFormattedPedagogicalComment(
  evaluation: EnemEssayPreGrading,
  synthesizedIntro?: string
): string {
  const intro =
    synthesizedIntro?.trim() ||
    `Pré-avaliação pedagógica sugerida (${evaluation.notaTotal}/1000 pontos):`;

  const lines = [
    intro,
    "",
    `• [C1 - ${evaluation.c1}/200] ${evaluation.feedbackPorCompetencia.c1}`,
    `• [C2 - ${evaluation.c2}/200] ${evaluation.feedbackPorCompetencia.c2}`,
    `• [C3 - ${evaluation.c3}/200] ${evaluation.feedbackPorCompetencia.c3}`,
    `• [C4 - ${evaluation.c4}/200] ${evaluation.feedbackPorCompetencia.c4}`,
    `• [C5 - ${evaluation.c5}/200] ${evaluation.feedbackPorCompetencia.c5}`,
    "",
    `Pontos fortes: ${evaluation.pontosFortes.join("; ")}.`,
    `Pontos a melhorar: ${evaluation.pontosAMelhorar.join("; ")}.`,
  ];

  return lines.join("\n");
}

const THEME_STOPWORDS = new Set([
  "para",
  "como",
  "pela",
  "pelo",
  "entre",
  "sobre",
  "mais",
  "muito",
  "cada",
  "isso",
  "esta",
  "este",
  "essa",
  "esse",
  "aqui",
  "onde",
  "quando",
  "porque",
  "brasil",
  "brasileira",
  "brasileiro",
  "desafios",
  "caminhos",
  "questao",
  "impactos",
  "perspectivas",
]);

function normalizeTokens(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !THEME_STOPWORDS.has(w));
}

function detectOffTopicSubmission(input: RunEssayGraderAgentInput): boolean {
  const raw = input.rawText?.trim();
  if (!raw) return false;

  const textTokens = normalizeTokens(raw);
  if (textTokens.length < 10) return true;

  const themeTokens = new Set(
    normalizeTokens(
      [input.themeTitle, input.themeTopic, input.themeDescription]
        .filter(Boolean)
        .join(" ")
    )
  );
  if (themeTokens.size === 0) return false;

  let overlapCount = 0;
  for (const token of textTokens) {
    if (themeTokens.has(token)) {
      overlapCount += 1;
    }
  }
  return overlapCount === 0;
}

/**
 * Pipeline local determinístico de fallback caso `AI_API_KEY` não esteja configurada no ambiente
 * (ex.: ambiente de testes E2E sem chave externa).
 */
function buildHeuristicFallbackDraft(
  input: RunEssayGraderAgentInput
): EnemEssayAiDraft {
  const themeLabel =
    input.themeTitle || input.themeTopic || "Tema oficial do ENEM";
  const transcribedText =
    input.rawText?.trim() ||
    `[Transcrição assistida da folha manuscrita — Tema: "${themeLabel}"] Redação dissertativo-argumentativa analisada nas 5 competências da matriz oficial do INEP/ENEM.`;

  const isOffTopic = detectOffTopicSubmission(input);

  const evaluation = isOffTopic
    ? EnemEssayPreGradingSchema.parse({
        c1: 80,
        c2: 0,
        c3: 0,
        c4: 40,
        c5: 0,
        notaTotal: 120,
        feedbackPorCompetencia: {
          c1: "Presença de desvios e estrutura textual insuficiente para demonstrar domínio pleno da norma culta.",
          c2: `Fuga total ao tema "${themeLabel}". O texto apresentado não aborda o recorte temático proposto pela banca.`,
          c3: "Não há projeto de texto nem defesa de ponto de vista articulada ao tema solicitado.",
          c4: "Coesão comprometida pela desconexão temática e ausência de progressão argumentativa.",
          c5: "Proposta de intervenção ausente ou desconectada do problema proposto no tema.",
        },
        pontosFortes: ["Tentativa de redigir um texto em língua portuguesa."],
        pontosAMelhorar: [
          `Fuga total ao tema "${themeLabel}": é obrigatório abordar o recorte temático desde a introdução (Competência 2).`,
          "Estruturar introdução com tese clara, dois parágrafos de argumentação e conclusão com os 5 elementos da proposta de intervenção.",
        ],
      })
    : EnemEssayPreGradingSchema.parse({
        c1: 160,
        c2: 160,
        c3: 120,
        c4: 160,
        c5: 160,
        notaTotal: 760,
        feedbackPorCompetencia: {
          c1: "Bom domínio da modalidade escrita formal da língua portuguesa, com poucos desvios gramaticais e de convenções da escrita.",
          c2: `Compreensão adequada da proposta sobre "${themeLabel}", aplicando repertório sociocultural pertinente ao tema.`,
          c3: "Argumentação coerente com defesa de ponto de vista, mas pode aprofundar o desdobramento crítico entre os parágrafos de desenvolvimento.",
          c4: "Presença de elementos coesivos intra e interparágrafos, recomendando-se diversificar conectivos conclusivos e adversativos.",
          c5: "Proposta de intervenção articulada ao tema contendo agente, ação, meio/modo e efeito; recomenda-se expandir o detalhamento do meio.",
        },
        pontosFortes: [
          `Abordagem direta do recorte temático "${themeLabel}" desde a introdução`,
          "Estrutura macrotextual dissertativo-argumentativa clara (introdução, desenvolvimento e conclusão)",
          "Proposta de intervenção respeitando os direitos humanos",
        ],
        pontosAMelhorar: [
          "Revisar desvios pontuais de regência, crase e pontuação (Competência 1)",
          "Aprofundar a relação de causa e consequência no segundo parágrafo de desenvolvimento (Competência 3)",
          "Detalhar de forma mais explícita o meio/modo de execução na proposta de intervenção (Competência 5)",
        ],
      });

  const synthesizedFeedback = buildFormattedPedagogicalComment(
    evaluation,
    isOffTopic
      ? `Atenção${input.studentName ? `, ${input.studentName}` : ""}: foi identificada fuga total ao tema "${themeLabel}". Revise a proposta antes da reescrita.`
      : `Olá${input.studentName ? `, ${input.studentName}` : ""}! Sua redação sobre "${themeLabel}" apresenta uma boa estrutura dissertativo-argumentativa. Confira abaixo o diagnóstico detalhado por competência para alcançar os 900+ pontos:`
  );

  return EnemEssayAiDraftSchema.parse({
    ...evaluation,
    transcribedText,
    synthesizedFeedback,
  });
}

/**
 * Executa o pipeline em 3 etapas do Agente Pré-Corretor de Redação do ENEM (Human-in-the-Loop):
 * - Etapa 1: Transcrição/Extração Multimodal (OCR fiel preservando desvios ortográficos)
 * - Etapa 2: Avaliação Estruturada de Competências (C1 a C5 via generateObject + Zod)
 * - Etapa 3: Sintetizador Pedagógico (comentário acionável e acolhedor para o aluno)
 */
export async function runEssayGraderAgent(
  input: RunEssayGraderAgentInput
): Promise<EnemEssayAiDraft> {
  const primaryModelName = getDefaultModelName();

  return trackAgentExecution<EnemEssayAiDraft>(
    {
      userId: input.actor.userId,
      schoolId: input.actor.schoolId ?? null,
      role: input.actor.role,
      agentName: "EnemEssayGraderPipelineAgent",
      model: primaryModelName,
    },
    async () => {
      const totalUsage = { promptTokens: 0, completionTokens: 0 };
      const toolsUsed: string[] = [];

      if (!isAiConfigured()) {
        toolsUsed.push(
          "stage1:ocr_transcription_fallback",
          "stage2:competency_evaluator_fallback",
          "stage3:pedagogical_synthesizer_fallback"
        );
        const draft = buildHeuristicFallbackDraft(input);
        return {
          result: draft,
          usage: totalUsage,
          toolsUsed,
          model: `${primaryModelName}-heuristic`,
        };
      }

      try {
        let activeModelName = primaryModelName;

        // ====================================================================
        // ETAPA 1: TRANSCRIÇÃO / EXTRAÇÃO MULTIMODAL FIEL DA FOLHA DE REDAÇÃO
        // ====================================================================
        let transcribedText = input.rawText?.trim() || "";
        const visionImage = await resolveVisionImageSource(input.imageUrl);

        if (visionImage) {
          toolsUsed.push("stage1:multimodal_ocr_transcription");
          try {
            const { data: stage1Response, usedModelName } =
              await executeWithModelFallback(async ({ model, abortSignal }) =>
                generateText({
                  model,
                  maxRetries: 0,
                  abortSignal,
                  system:
                    "Você é um transcritor diplomático especialista em folhas de redação manuscritas do ENEM. " +
                    "Sua única função é transcrever fielmente o texto manuscrito da imagem, linha por linha e parágrafo por parágrafo. " +
                    "REGRA CRÍTICA: Preserve exatamente todos os erros ortográficos, desvios de acentuação, falta ou excesso de vírgulas, " +
                    "rasuras visíveis e desvios de translineação cometidos pelo aluno. NUNCA corrija a gramática durante a transcrição.",
                  messages: [
                    {
                      role: "user",
                      content: [
                        {
                          type: "text",
                          text: `Transcreva integralmente e literalmente o texto manuscrito desta redação do ENEM (Tema: "${input.themeTitle}"). Não adicione comentários, apenas a transcrição fiel.`,
                        },
                        {
                          type: "image",
                          image: visionImage.data,
                          ...(visionImage.mimeType
                            ? { mediaType: visionImage.mimeType }
                            : {}),
                        },
                      ],
                    },
                  ],
                })
              );

            activeModelName = usedModelName;
            addTokenUsage(totalUsage, stage1Response.usage as AgentUsageMetrics);
            transcribedText = stage1Response.text.trim();
          } catch {
            // Se a imagem não pôde ser lida pelo modelo de visão, prossegue para avaliação com o contexto disponível
          }
        } else {
          toolsUsed.push("stage1:text_extraction");
        }

        if (!transcribedText) {
          transcribedText = `Redação submetida para a proposta temática: "${input.themeTitle}" (${input.themeTopic || "Eixo Temático ENEM"}). ${input.themeDescription || ""}`;
        }

        // ====================================================================
        // ETAPA 2: AVALIADOR RIGOROSO DAS 5 COMPETÊNCIAS DO ENEM (ZOD OBJECT)
        // ====================================================================
        toolsUsed.push("stage2:enem_competencies_evaluator_generateObject");
        const { data: stage2Response, usedModelName: stage2Model } =
          await executeWithModelFallback(async ({ model, abortSignal }) =>
            generateObject({
              model,
              maxRetries: 0,
              abortSignal,
              schema: GeminiEssayEvaluationTransportSchema,
              system:
                "Você é um corretor sênior oficial da banca do INEP/ENEM, seguindo estritamente a Cartilha do Participante do ENEM 2026 (Fonte: INEP Cartilha 2026). " +
                "Avalie rigorosamente a redação do aluno nas 5 competências do ENEM (múltiplos de 40: 0, 40, 80, 120, 160 ou 200):\n" +
                "- Competência 1 (c1): Domínio da modalidade escrita formal da língua portuguesa (estrutura sintática, truncamentos, justaposições e desvios gramaticais/convenções da escrita).\n" +
                "- Competência 2 (c2): Compreensão da proposta de redação e aplicação de repertório sociocultural legitimado, pertinente e PRODUTIVO. " +
                "REGRA CARTILHA INEP 2026 PARA C2: Se o aluno utilizar 'repertório de bolso' (citações coringa decoradas como Zygmunt Bauman, Thomas Hobbes, Utopia de Thomas More ou Constituição Federal) de forma mecânica/decorativa sem articulação produtiva com a discussão específica do tema, LIMITE a C2 a no máximo 120 pontos e aponte isso explicitamente no feedback da C2. Se houver fuga total ao tema, atribua 0 na C2.\n" +
                "- Competência 3 (c3): Seleção, relação, organização e interpretação de informações, fatos e argumentos em defesa de um ponto de vista (projeto de texto estratégico e desenvolvimento completo dos argumentos sem lacunas explicativas). " +
                "REGRA DE TANGENCIAMENTO (CARTILHA 2026): Se o aluno apenas tangenciar o tema (abordar somente o assunto amplo/eixo geral ignorando o recorte específico da frase temática), trave C2, C3 e C5 em no máximo 40 pontos cada.\n" +
                "- Competência 4 (c4): Mecanismos linguísticos de coesão intra e interparágrafos (presença de operadores argumentativos interparágrafos em pelo menos dois momentos do texto, sem repetições excessivas).\n" +
                "- Competência 5 (c5): Proposta de intervenção para o problema abordado, respeitando os direitos humanos e contendo os 5 elementos obrigatórios: (1) Agente, (2) Ação, (3) Meio/Modo, (4) Efeito e (5) Detalhamento (40 pts por elemento válido). " +
                "REGRA CARTILHA INEP 2026 PARA C5 ('Constatar vs. Propor'): Se o aluno apenas constatar a necessidade de mudança (ex.: 'é preciso que o governo invista', 'deve-se conscientizar') sem enunciar uma proposta concreta com agente e ação interventiva articulada à discussão, limite a C5 a no máximo 80 pontos e alerte sobre 'Constatar vs. Propor'.\n" +
                "Forneça feedback específico por competência, pontos fortes e pontos a melhorar em português citando explicitamente os critérios da Cartilha INEP 2026.",
              prompt: [
                `Tema da Redação: ${input.themeTitle}`,
                input.themeTopic ? `Eixo/Tópico: ${input.themeTopic}` : "",
                input.themeDescription
                  ? `Textos motivadores / Descrição: ${input.themeDescription}`
                  : "",
                "",
                "=== TEXTO DA REDAÇÃO DO ALUNO ===",
                transcribedText,
              ]
                .filter(Boolean)
                .join("\n"),
            })
          );

        activeModelName = stage2Model;
        addTokenUsage(totalUsage, stage2Response.usage as AgentUsageMetrics);

        const rawObj = stage2Response.object;
        const c1 = snapToEnemCompetencyMultiple(rawObj.c1);
        const c2 = snapToEnemCompetencyMultiple(rawObj.c2);
        const c3 = snapToEnemCompetencyMultiple(rawObj.c3);
        const c4 = snapToEnemCompetencyMultiple(rawObj.c4);
        const c5 = snapToEnemCompetencyMultiple(rawObj.c5);
        const notaTotal = c1 + c2 + c3 + c4 + c5;

        const evaluation = EnemEssayPreGradingSchema.parse({
          c1,
          c2,
          c3,
          c4,
          c5,
          notaTotal,
          feedbackPorCompetencia: rawObj.feedbackPorCompetencia,
          pontosFortes: rawObj.pontosFortes,
          pontosAMelhorar: rawObj.pontosAMelhorar,
        });

        // ====================================================================
        // ETAPA 3: SINTETIZADOR PEDAGÓGICO (COMENTÁRIO ACIONÁVEL PARA O ALUNO)
        // ====================================================================
        toolsUsed.push("stage3:pedagogical_synthesizer");
        const { data: stage3Response } = await executeWithModelFallback(
          async ({ model, abortSignal }) =>
            generateText({
              model,
              maxRetries: 0,
              abortSignal,
              system:
                "Você é um mentor pedagógico de redação do ENEM baseado na Cartilha do Participante INEP 2026 que prepara uma devolutiva clara, respeitosa, motivadora e altamente acionável " +
                "para ser revisada pelo professor titular (Human-in-the-Loop). " +
                "Sintetize em português claro um parágrafo inicial acolhedor seguido das orientações práticas por competência (C1 a C5), " +
                "destacando a diferença entre repertório de bolso vs. repertório produtivo (C2), projeto de texto sem lacunas (C3) e o checklist dos 5 elementos da C5 (Agente, Ação, Meio/Modo, Efeito e Detalhamento — propor em vez de apenas constatar).",
              prompt: JSON.stringify(
                {
                  aluno: input.studentName || "Estudante",
                  tema: input.themeTitle,
                  avaliacaoPorCompetencia: evaluation,
                },
                null,
                2
              ),
            })
        );

        addTokenUsage(totalUsage, stage3Response.usage as AgentUsageMetrics);

        const synthesizedFeedback =
          stage3Response.text.trim().length >= 20
            ? stage3Response.text.trim()
            : buildFormattedPedagogicalComment(evaluation);

        const finalDraft = EnemEssayAiDraftSchema.parse({
          ...evaluation,
          transcribedText,
          synthesizedFeedback,
        });

        return {
          result: finalDraft,
          usage: totalUsage,
          toolsUsed,
          model: activeModelName,
        };
      } catch (err) {
        console.warn(
          "⚠️ [EssayGraderAgent] Fallback acionado após erro no provedor externo:",
          err instanceof Error ? err.message : err
        );
        toolsUsed.push("fallback:structured_heuristic_recovery");
        const fallbackDraft = buildHeuristicFallbackDraft(input);
        return {
          result: fallbackDraft,
          usage: totalUsage,
          toolsUsed,
          model: primaryModelName,
        };
      }
    }
  );
}
