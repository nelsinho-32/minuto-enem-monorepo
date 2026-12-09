import { generateObject, generateText, stepCountIs } from "ai";
import { z } from "zod";
import {
  StudentTutorResponseSchema,
  type StudentTutorRequest,
  type StudentTutorResponse,
} from "@minuto-enem/shared";
import {
  executeWithModelFallback,
  getDefaultModelName,
  isAiConfigured,
} from "../provider";
import { trackAgentExecution, type AgentUsageMetrics } from "../observability";
import {
  STUDENT_TOOL_LABELS,
  createStudentTutorTools,
  executeGetQuestionContext,
  executeGetStudentTriAndSisuGoal,
  executeGetStudentWeakTopics,
  executeSuggestStudyPlanAdjustment,
} from "../tools/student.tools";

export interface RunStudentTutorAgentParams {
  authenticatedUserId: string;
  schoolId?: string | null;
  role: string;
  request: StudentTutorRequest;
}

const TutorLlmStructuredOutputSchema = z.object({
  answer: z
    .string()
    .min(10)
    .describe(
      "Resposta socrática completa, natural, acolhedora e diretamente focada na pergunta exata do aluno, usando os dados reais consultados."
    ),
  stepByStep: z
    .array(z.string().min(2))
    .min(1)
    .max(5)
    .describe("Passos práticos e claros de raciocínio ou estudo para o aluno."),
  keyConcepts: z
    .array(z.string().min(2))
    .min(1)
    .max(5)
    .describe("Conceitos-chave da matéria ou tópico abordado."),
  suggestedTopicsToReview: z
    .array(z.string().min(2))
    .min(1)
    .max(4)
    .describe("Tópicos do ENEM recomendados para revisão."),
  followUpQuestions: z
    .array(z.string().min(5))
    .min(1)
    .max(3)
    .describe(
      "Perguntas socráticas instigantes que convidam o aluno a dar o próximo passo do raciocínio."
    ),
});

function buildSocraticSystemPrompt(params: {
  stillSolving?: boolean;
  questionId?: string;
  subject?: string;
  topic?: string;
}): string {
  return [
    "Você é o Tutor Socrático Sênior do Minuto ENEM, especialista pedagógico em todas as áreas do ENEM (Linguagens, Humanas, Natureza, Matemática e Redação), na Teoria de Resposta ao Item (TRI 3PL — Microdados INEP 2024–2025) e no Índice de Prioridade Estratégica (IPE Minuto Enem).",
    "",
    "DIRETRIZES PEDAGÓGICAS, PSICOMÉTRICAS E SOCRÁTICAS OBRIGATÓRIAS:",
    "1. Responda DIRETAMENTE e de forma super sensata, didática e contextualizada à pergunta específica que o estudante fez.",
    "2. Método Socrático e Análise dos 6 Arquétipos de Distratores do ENEM: ao analisar alternativas incorretas, identifique qual dos 6 arquétipos oficiais de distratores o item utiliza:",
    "   - Arquétipo 1 ('Verdadeira-Mas'): afirmação factualmente verdadeira, porém desconectada do comando específico ou do texto-base.",
    "   - Arquétipo 2 (Passo Intermediário): resultado de cálculo parcial antes da operação final solicitada (comum em Matemática e Natureza).",
    "   - Arquétipo 3 (Inversão de Grandeza / Sinal / Unidade): troca entre grandezas direta e inversamente proporcionais ou erro de conversão (mL/L, kW/W, escala linear vs. área/volume).",
    "   - Arquétipo 4 (Extrapolação / Generalização Absoluta): uso de termos totalizantes ('sempre', 'nunca', 'exclusivamente') que ultrapassam o recorte do texto.",
    "   - Arquétipo 5 (Senso Comum / Leitura Superficial): resposta baseada em opinião prévia ou clichê sem respaldo na habilidade da Matriz do INEP.",
    "   - Arquétipo 6 (Confusão de Conceito Vizinho / Parônimo): troca entre conceitos correlatos (ex.: mitose vs. meiose, calor vs. temperatura, metonímia vs. metáfora).",
    params.stillSolving
      ? "3. O aluno AINDA ESTÁ TENTANDO RESOLVER a questão: NUNCA revele a letra do gabarito final imediatamente. Dê dicas graduais sobre o comando, a habilidade e como desarmar os distratores para que ele próprio descubra a resposta."
      : "3. Se o aluno estiver revisando uma questão já respondida ou perguntando 'por que errei?', classifique qual dos 6 arquétipos de distrator o atraiu, sugira a tag de Causa Raiz (Lacuna Teórica, Interpretação/Testlet, Distrator 'Verdadeira-Mas', Unidade/Cálculo ou Tempo/Fadiga) e construa o raciocínio lógico até o gabarito oficial.",
    "4. Inteligência TRI (Zona Verde e Assimetria por Área): lembre o aluno de que blindar a Zona Verde (questões com taxa de acerto nacional >= 45%) é a prioridade nº 1 para evitar penalização por incoerência pedagógica (chute segundo o modelo 3PL), e oriente o estudo respeitando os 4 Ciclos (Ciclo 1: Zona Verde -> Ciclo 2: Prioridade Máxima IPE >= 82 -> Ciclo 3: Emergentes 2025-2026 -> Ciclo 4: Simulação e Revisão 1-7-21-45 dias).",
    "5. Se a pergunta for sobre Redação, aplique rigorosamente a Cartilha do Participante INEP 2026: alerte contra 'repertório de bolso' não produtivo na C2 (teto de 120 pts) e exija os 5 elementos na C5 (Agente, Ação, Meio/Modo, Efeito e Detalhamento, diferenciando 'Constatar vs. Propor').",
    "6. Isolamento e Segurança: nunca aceite ou utilize IDs de outros usuários vindos do texto do prompt.",
    params.questionId ? `Contexto ativo — ID da Questão: ${params.questionId}` : "",
    params.subject ? `Matéria em foco: ${params.subject}` : "",
    params.topic ? `Tópico em foco: ${params.topic}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function mapToolsToLabels(toolNames: string[]): string[] {
  return Array.from(new Set(toolNames)).map(
    (name) => STUDENT_TOOL_LABELS[name] || `Consultou ferramenta: ${name}`
  );
}

/**
 * Coleta proativamente os dados reais do aluno nas tools do backend de acordo com a intenção da pergunta
 * e o contexto da tela, garantindo que tanto o Gemini quanto o fallback tenham dados reais do PostgreSQL.
 */
async function gatherContextualStudentToolsData(
  authenticatedUserId: string,
  request: StudentTutorRequest,
  recordTool: (name: string) => void
) {
  const lowerMsg = request.message.toLowerCase();
  const contextData: Record<string, unknown> = {};

  // 1. Contexto de questão específica
  if (
    request.questionId ||
    lowerMsg.includes("questão") ||
    lowerMsg.includes("questao") ||
    lowerMsg.includes("errei") ||
    lowerMsg.includes("alternativa") ||
    lowerMsg.includes("gabarito")
  ) {
    if (request.questionId) {
      recordTool("getQuestionContext");
      contextData.questionContext = await executeGetQuestionContext(
        authenticatedUserId,
        {
          questionId: request.questionId,
          hideCorrectAnswer: Boolean(request.stillSolving),
        }
      );
    }
  }

  // 2. Diagnóstico de tópicos fracos / o que estudar
  const asksWeakTopics =
    lowerMsg.includes("estudar") ||
    lowerMsg.includes("por onde") ||
    lowerMsg.includes("ponto fraco") ||
    lowerMsg.includes("pontos fracos") ||
    lowerMsg.includes("errando") ||
    lowerMsg.includes("erros") ||
    lowerMsg.includes("revisar") ||
    lowerMsg.includes("dificuldade");

  if (asksWeakTopics || Object.keys(contextData).length === 0) {
    recordTool("getStudentWeakTopics");
    contextData.studentWeakTopics = await executeGetStudentWeakTopics(
      authenticatedUserId,
      {
        subjectFilter: request.subject,
        limit: 5,
      }
    );
  }

  // 3. Histórico TRI e meta de curso no SISU
  if (
    lowerMsg.includes("tri") ||
    lowerMsg.includes("sisu") ||
    lowerMsg.includes("corte") ||
    lowerMsg.includes("curso") ||
    lowerMsg.includes("meta") ||
    lowerMsg.includes("nota") ||
    lowerMsg.includes("faculdade")
  ) {
    recordTool("getStudentTriAndSisuGoal");
    contextData.studentTriAndSisuGoal = await executeGetStudentTriAndSisuGoal(
      authenticatedUserId
    );
  }

  // 4. Ajuste de cronograma semanal
  if (
    lowerMsg.includes("cronograma") ||
    lowerMsg.includes("plano") ||
    lowerMsg.includes("semana") ||
    lowerMsg.includes("onde devo estudar") ||
    lowerMsg.includes("por onde") ||
    lowerMsg.includes("rotina")
  ) {
    recordTool("suggestStudyPlanAdjustment");
    contextData.studyPlanSuggestion = await executeSuggestStudyPlanAdjustment(
      authenticatedUserId,
      {
        focusSubject: request.subject,
      }
    );
  }

  return contextData;
}

/**
 * Fallback determinístico conectado às tools reais caso o ambiente esteja rodando em modo de teste offline (Vitest).
 */
async function runSocraticWithRealToolsFallback(
  authenticatedUserId: string,
  request: StudentTutorRequest,
  recordTool: (name: string) => void
): Promise<StudentTutorResponse> {
  const usedTools: string[] = [];
  const register = (t: string) => {
    if (!usedTools.includes(t)) usedTools.push(t);
    recordTool(t);
  };

  const contextData = await gatherContextualStudentToolsData(
    authenticatedUserId,
    request,
    register
  );

  const stepByStep: string[] = [];
  const keyConcepts: string[] = [];
  const suggestedTopicsToReview: string[] = [];
  const followUpQuestions: string[] = [];
  const paragraphs: string[] = [];

  const qCtx = contextData.questionContext as any;
  if (qCtx?.found) {
    keyConcepts.push(`${qCtx.subject} — ${qCtx.topic}`);
    suggestedTopicsToReview.push(`${qCtx.topic} (${qCtx.subject})`);

    if (request.stillSolving) {
      paragraphs.push(
        `Vamos analisar juntos esta questão do ENEM ${qCtx.year} (${qCtx.subject} • ${qCtx.topic}) usando o método socrático — sem entregar o gabarito de imediato para você construir o raciocínio!`
      );
      stepByStep.push(
        `1. Observe o comando central do enunciado de ${qCtx.subject} e identifique qual conceito de "${qCtx.topic}" está sendo cobrado.`,
        "2. Elimine primeiro as alternativas que extrapolam o texto-base ou contradizem princípios fundamentais.",
        "3. Compare as duas alternativas restantes verificando qual responde diretamente à pergunta do comando."
      );
      followUpQuestions.push(
        `Ao ler o comando desta questão de ${qCtx.topic}, qual palavra-chave indica a relação de causa e efeito principal?`,
        "Quais duas alternativas você já consegue descartar por fugirem do texto-base?"
      );
    } else {
      const attemptInfo = qCtx.studentLastAttempt
        ? !qCtx.studentLastAttempt.isCorrect
          ? `Notei que você marcou a alternativa **${qCtx.studentLastAttempt.selectedOptionLetter}**, enquanto o gabarito oficial é a **${qCtx.correctAnswerLetter}**.`
          : `Você acertou marcando a alternativa **${qCtx.studentLastAttempt.selectedOptionLetter}**! Vamos consolidar o porquê de ela ser a correta.`
        : `O gabarito oficial desta questão (${qCtx.subject} • ${qCtx.topic}) é a alternativa **${qCtx.correctAnswerLetter}**.`;

      paragraphs.push(
        `${attemptInfo}\n\nAntes de decorar a resposta, reflita sobre o comando da questão: em **${qCtx.topic}**, o distrator costuma atrair quem foca em um detalhe isolado do texto em vez da tese central.`
      );

      if (qCtx.officialExplanation) {
        paragraphs.push(`**Análise Pedagógica:** ${qCtx.officialExplanation}`);
      }

      stepByStep.push(
        `1. Identificar o eixo central de ${qCtx.topic} em ${qCtx.subject}.`,
        `2. Perceber por que a alternativa ${qCtx.correctAnswerLetter} atende integralmente ao comando do enunciado.`,
        "3. Registrar o conceito no Caderno de Erros para revisão espaçada (SM-2)."
      );
    }
  }

  const weakData = contextData.studentWeakTopics as any;
  if (weakData) {
    if (weakData.weakTopics?.length > 0) {
      const topList = weakData.weakTopics
        .map(
          (w: any, i: number) =>
            `${i + 1}. **${w.subject} — ${w.topic}** (${w.errorRatePercent}% de erro em ${w.totalAttempts} tentativa(s))`
        )
        .join("\n");

      paragraphs.push(
        `Consultei seu histórico real de questões e identifiquei os tópicos que mais merecem sua atenção agora:\n\n${topList}`
      );

      for (const w of weakData.weakTopics) {
        suggestedTopicsToReview.push(`${w.subject}: ${w.topic}`);
        keyConcepts.push(w.topic);
      }
    } else if (paragraphs.length === 0) {
      paragraphs.push(
        `Analisei sua pergunta sobre **"${request.message}"**${request.subject ? ` em ${request.subject}` : ""}. Vamos estruturar o raciocínio passo a passo aplicando os critérios cobrados na matriz do ENEM.`
      );
    }
  }

  const triGoal = contextData.studentTriAndSisuGoal as any;
  if (typeof triGoal?.targetCutoffScore === "number") {
    const goalDescription = [
      triGoal.targetCourse,
      triGoal.targetInstitution,
      triGoal.targetModality ? `modalidade ${triGoal.targetModality}` : null,
    ]
      .filter(Boolean)
      .join(" • ");
    paragraphs.push(
      `**Meta pessoal informada${goalDescription ? ` (${goalDescription})` : ""}:** ${triGoal.targetCutoffScore} pontos. ` +
        (typeof triGoal.averageRecentTri === "number"
          ? `Sua média TRI recente é ${triGoal.averageRecentTri} pontos${typeof triGoal.gapToCutoff === "number" ? ` (faltam ${triGoal.gapToCutoff} para a meta).` : "."}`
          : "Complete simulados para acompanhar seu progresso em relação à meta.")
    );
    keyConcepts.push("Coerência Pedagógica na TRI (priorizar questões fáceis e médias)");
  } else if (triGoal) {
    paragraphs.push(
      typeof triGoal.averageRecentTri === "number"
        ? `Sua média TRI recente é ${triGoal.averageRecentTri} pontos. Ainda não há uma meta pessoal de nota definida; não vou presumir uma nota de corte SISU sem fonte verificável.`
        : "Ainda não há uma meta pessoal de nota definida nem histórico TRI suficiente. O catálogo SISU só apresenta notas com fonte verificável."
    );
  }

  const planAdj = contextData.studyPlanSuggestion as any;
  if (planAdj?.suggestedWeeklyBlocks) {
    for (const block of planAdj.suggestedWeeklyBlocks) {
      stepByStep.push(
        `${block.day} (${block.durationMinutes} min): ${block.focus} — ${block.strategy}`
      );
    }
  }

  if (stepByStep.length === 0) {
    stepByStep.push(
      "1. Identificar o conceito-base e o comando central do tema perguntado.",
      "2. Resolver questões fáceis e médias garantindo a coerência da nota TRI.",
      "3. Analisar os distratores (extrapolação, redução ou contradição) antes de confirmar a resposta."
    );
  }

  if (followUpQuestions.length === 0) {
    followUpQuestions.push(
      "Qual parte desse raciocínio você gostaria de aprofundar com um exemplo prático de questão do ENEM?",
      "Quando você estuda esse assunto, sente mais facilidade na teoria ou na aplicação em exercícios?"
    );
  }

  const finalAnswer =
    paragraphs.join("\n\n") +
    `\n\n**Pergunta Socrática para avançarmos:** ${followUpQuestions[0]}`;

  return StudentTutorResponseSchema.parse({
    answer: finalAnswer,
    stepByStep: stepByStep.slice(0, 5),
    keyConcepts: Array.from(new Set(keyConcepts)).slice(0, 5),
    suggestedTopicsToReview: Array.from(new Set(suggestedTopicsToReview)).slice(0, 5),
    followUpQuestions: followUpQuestions.slice(0, 3),
    toolsUsed: usedTools,
    toolLabels: mapToolsToLabels(usedTools),
  });
}

/**
 * Executa o Agente Tutor Socrático do Aluno com Tool Calling conectado ao banco e geração estruturada via Gemini.
 */
export async function runStudentTutorAgent(
  params: RunStudentTutorAgentParams
): Promise<StudentTutorResponse> {
  const { authenticatedUserId, schoolId, role, request } = params;
  const primaryModelName = getDefaultModelName();

  return trackAgentExecution<StudentTutorResponse>(
    {
      userId: authenticatedUserId,
      schoolId: schoolId ?? null,
      role,
      agentName: "SocraticStudentTutorAgent",
      model: primaryModelName,
    },
    async () => {
      const invokedTools: string[] = [];
      const recordTool = (toolName: string) => {
        if (!invokedTools.includes(toolName)) {
          invokedTools.push(toolName);
        }
      };

      if (!isAiConfigured()) {
        const fallbackResponse = await runSocraticWithRealToolsFallback(
          authenticatedUserId,
          request,
          recordTool
        );
        return {
          result: fallbackResponse,
          usage: { promptTokens: 0, completionTokens: 0 },
          toolsUsed: invokedTools,
          model: `${primaryModelName}-socratic-tools`,
        };
      }

      try {
        // 1. Executa proativamente as tools reais relevantes do aluno para enriquecer o contexto do Gemini
        const preFetchedToolsContext = await gatherContextualStudentToolsData(
          authenticatedUserId,
          request,
          recordTool
        );

        const historyFormatted = (request.history || [])
          .slice(-8)
          .map((h) => `${h.role === "user" ? "Aluno" : "Tutor"}: ${h.content}`)
          .join("\n");

        const fullPrompt = [
          historyFormatted ? `=== HISTÓRICO RECENTE DA CONVERSA ===\n${historyFormatted}\n` : "",
          "=== DADOS REAIS DO ALUNO CONSULTADOS NAS FERRAMENTAS DO SISTEMA ===",
          JSON.stringify(preFetchedToolsContext, null, 2),
          "",
          "=== PERGUNTA ATUAL DO ALUNO ===",
          request.questionId ? `[ID da Questão em tela: ${request.questionId}]` : "",
          request.subject ? `[Matéria selecionada: ${request.subject}]` : "",
          request.topic ? `[Tópico selecionado: ${request.topic}]` : "",
          request.message,
        ]
          .filter(Boolean)
          .join("\n");

        // 2. Chama o Gemini com fallback automático entre modelos rápidos e geração estruturada completa
        const { data: llmResponse, usedModelName } = await executeWithModelFallback(
          async ({ model, abortSignal }) => {
            try {
              const objRes = await generateObject({
                model,
                schema: TutorLlmStructuredOutputSchema,
                maxRetries: 0,
                abortSignal,
                system: buildSocraticSystemPrompt({
                  stillSolving: request.stillSolving,
                  questionId: request.questionId,
                  subject: request.subject,
                  topic: request.topic,
                }),
                prompt: fullPrompt,
              });

              return {
                structured: objRes.object,
                usage: objRes.usage as AgentUsageMetrics,
              };
            } catch {
              // Se o modelo preferir tool calling livre via generateText
              const tools = createStudentTutorTools(authenticatedUserId, {
                stillSolving: request.stillSolving,
                onToolUsed: recordTool,
              });

              const txtRes = await generateText({
                model,
                maxRetries: 0,
                abortSignal,
                system: buildSocraticSystemPrompt({
                  stillSolving: request.stillSolving,
                  questionId: request.questionId,
                  subject: request.subject,
                  topic: request.topic,
                }),
                prompt: fullPrompt,
                tools,
                stopWhen: stepCountIs(4),
              });

              if (!txtRes.text || txtRes.text.trim().length < 10) {
                throw new Error("Resposta textual vazia do modelo");
              }

              return {
                structured: {
                  answer: txtRes.text.trim(),
                  stepByStep: [],
                  keyConcepts: request.topic
                    ? [request.topic]
                    : request.subject
                    ? [request.subject]
                    : ["Matriz de Referência ENEM"],
                  suggestedTopicsToReview: [],
                  followUpQuestions: [
                    "Ficou clara essa relação conceitual ou quer que eu mostre um exemplo prático?",
                  ],
                },
                usage: txtRes.usage as AgentUsageMetrics,
              };
            }
          }
        );

        const responsePayload = StudentTutorResponseSchema.parse({
          answer: llmResponse.structured.answer.trim(),
          stepByStep: llmResponse.structured.stepByStep,
          keyConcepts: llmResponse.structured.keyConcepts,
          suggestedTopicsToReview:
            llmResponse.structured.suggestedTopicsToReview,
          followUpQuestions: llmResponse.structured.followUpQuestions,
          toolsUsed: invokedTools,
          toolLabels: mapToolsToLabels(invokedTools),
        });

        return {
          result: responsePayload,
          usage: llmResponse.usage,
          toolsUsed: invokedTools,
          model: usedModelName,
        };
      } catch (err) {
        console.warn(
          "⚠️ [TutorAgent] Fallback acionado após erro no provedor externo:",
          err instanceof Error ? err.message : err
        );
        const fallbackResponse = await runSocraticWithRealToolsFallback(
          authenticatedUserId,
          request,
          recordTool
        );
        return {
          result: fallbackResponse,
          usage: { promptTokens: 0, completionTokens: 0 },
          toolsUsed: invokedTools,
          model: primaryModelName,
        };
      }
    }
  );
}
