import { Role } from "@prisma/client";
import { generateObject } from "ai";
import { z } from "zod";
import {
  ClassroomInterventionResponseSchema,
  SchoolWeeklyDigestResponseSchema,
  type ClassroomInterventionResponse,
  type SchoolWeeklyDigestResponse,
} from "@minuto-enem/shared";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../errors/AppError";
import {
  executeWithModelFallback,
  getDefaultModelName,
  isAiConfigured,
} from "../provider";
import { trackAgentExecution, type AgentUsageMetrics } from "../observability";
import {
  type ClassroomToolActor,
  executeFindQuestionsByWeakTopics,
  executeGetAtRiskStudents,
  executeGetClassroomPerformanceMetrics,
} from "../tools/classroom.tools";

/**
 * Fluxo 1: Analisa a turma e retorna JSON estruturado com resumo executivo,
 * 3 principais gargalos, alunos em risco e uma lista de questões reais sugeridas
 * pronta para virar tarefa no `TaskBuilderModal`.
 */
export async function generateClassroomIntervention(
  classroomId: string,
  actor: ClassroomToolActor
): Promise<ClassroomInterventionResponse> {
  const modelName = getDefaultModelName();

  return trackAgentExecution<ClassroomInterventionResponse>(
    {
      userId: actor.userId,
      schoolId: actor.schoolId ?? null,
      role: actor.role,
      agentName: "PedagogicalClassroomInterventionAgent",
      model: modelName,
    },
    async () => {
      const toolsUsed: string[] = [
        "getClassroomPerformanceMetrics",
        "getAtRiskStudents",
        "findQuestionsByWeakTopics",
      ];

      // 1. Executa as tools reais com validação estrita de escopo (escola/turma)
      const [metrics, riskData] = await Promise.all([
        executeGetClassroomPerformanceMetrics(classroomId, actor),
        executeGetAtRiskStudents(classroomId, actor),
      ]);

      const rawCells = metrics.weakCells.slice(0, 3);
      const topBottlenecks =
        rawCells.length > 0
          ? rawCells.map((c) => ({
              subject: c.subject,
              topic: c.topic,
              errorRatePercent: c.errorRatePercent,
              accuracyPercent: c.accuracyPercent,
              pedagogicalRecommendation:
                c.errorRatePercent >= 65
                  ? `Intervenção prioritária: aplicar lista dirigida de ${c.topic} (${c.subject}) e gravar devolutiva comentada dos distratores.`
                  : `Reforço preventivo: revisar conceitos-base de ${c.topic} com questões de nível fácil e médio para elevar a coerência TRI da turma.`,
            }))
          : [
              {
                subject: "Matemática",
                topic: "Interpretação de Gráficos, Funções e Porcentagem",
                errorRatePercent: 45,
                accuracyPercent: 55,
                pedagogicalRecommendation:
                  "Aplicar bateria diagnóstica inicial de 8 questões para mapear a proficiência TRI da turma.",
              },
              {
                subject: "Natureza",
                topic: "Ecologia, Eletrodinâmica e Estequiometria",
                errorRatePercent: 42,
                accuracyPercent: 58,
                pedagogicalRecommendation:
                  "Consolidar leitura de enunciados contextualizados do ENEM com resolução passo a passo.",
              },
              {
                subject: "Linguagens",
                topic: "Estratégias Argumentativas e Coesão (Redação C3/C4)",
                errorRatePercent: 38,
                accuracyPercent: 62,
                pedagogicalRecommendation:
                  "Realizar treino de projeto de texto e conectivos interparágrafos na Oficina Nota 1000.",
              },
            ];

      const weakTopicNames = topBottlenecks.map((b) => b.topic);
      const weakSubjectNames = topBottlenecks.map((b) => b.subject);

      const suggestedQuestions = await executeFindQuestionsByWeakTopics(
        {
          topics: weakTopicNames,
          subjects: weakSubjectNames,
          limit: 8,
        },
        actor
      );

      const primarySubject = topBottlenecks[0]?.subject || "Geral";
      const primaryTopic = topBottlenecks[0]?.topic || "Revisão Geral ENEM";

      const overallHealthStatus: "CRITICAL" | "WARNING" | "GOOD" | "EXCELLENT" =
        metrics.classAverageAccuracyPercent >= 75
          ? "EXCELLENT"
          : metrics.classAverageAccuracyPercent >= 60
          ? "GOOD"
          : metrics.classAverageAccuracyPercent >= 42 ||
            metrics.totalAnalyzedAttempts === 0
          ? "WARNING"
          : "CRITICAL";

      let executiveSummary =
        metrics.totalAnalyzedAttempts > 0
          ? `A turma "${metrics.classroomName}" (${metrics.studentsCount} aluno(s)) apresenta acurácia média de ${metrics.classAverageAccuracyPercent}% (Top 25%: ${metrics.classTop25AccuracyPercent}%) em ${metrics.totalAnalyzedAttempts} tentativa(s) analisada(s). ` +
            `Os principais gargalos concentram-se em ${topBottlenecks.map((b) => `${b.topic} (${b.errorRatePercent}% de erro)`).join(", ")}. ` +
            (riskData.atRiskStudents.length > 0
              ? `Foram identificados ${riskData.atRiskStudents.length} aluno(s) precisando de acompanhamento ativo por queda de ritmo ou acurácia.`
              : "Todos os alunos ativos mantêm frequência regular de estudos.")
          : `A turma "${metrics.classroomName}" possui ${metrics.studentsCount} aluno(s) matriculado(s). Recomendamos aplicar a lista diagnóstica sugerida abaixo (${suggestedQuestions.length} questões selecionadas do banco) para calibrar o mapa de calor e a curva TRI da sala.`;

      let suggestedTitle = `Reforço Dirigido (IA): ${primarySubject} — ${primaryTopic}`;

      // 2. Se o provedor de IA externo estiver configurado, refina o resumo executivo e recomendações via generateObject
      let usage: AgentUsageMetrics = { promptTokens: 0, completionTokens: 0 };
      let activeModelName = modelName;

      if (isAiConfigured()) {
        try {
          const refinementSchema = z.object({
            executiveSummary: z.string().min(10),
            suggestedTaskTitle: z.string().min(5),
            bottleneckRecommendations: z.array(z.string().min(5)).min(1).max(3),
          });

          const { data: llmRefinement, usedModelName } =
            await executeWithModelFallback(async ({ model, abortSignal }) =>
              generateObject({
                model,
                maxRetries: 0,
                abortSignal,
                schema: refinementSchema,
                system:
                  "Você é um Coordenador Pedagógico Sênior especialista no ENEM, na Teoria de Resposta ao Item (TRI 3PL — Microdados INEP 2024–2025) e no Índice de Prioridade Estratégica (IPE Minuto Enem). " +
                  "Com base nas métricas reais da turma, redija um resumo executivo direto comparando a turma com a Zona Verde TRI (>45% de acerto nacional) e os tópicos de Prioridade Máxima (IPE >= 82), " +
                  "um título engajador para a lista de reforço e recomendações práticas para os 3 gargalos citando como desarmar os 6 arquétipos de distratores ('Verdadeira-Mas', passo intermediário, inversão de grandeza/unidade, extrapolação, senso comum e conceito vizinho) e como aplicar blocos de testlets (5 questões sobre o mesmo texto-base, padrão ENEM 2025–2026).",
                prompt: JSON.stringify({
                  turma: metrics.classroomName,
                  mediaAcuracia: metrics.classAverageAccuracyPercent,
                  totalTentativas: metrics.totalAnalyzedAttempts,
                  gargalos: topBottlenecks,
                  alunosEmRiscoCount: riskData.atRiskStudents.length,
                }),
              })
            );

          activeModelName = usedModelName;
          usage = llmRefinement.usage as AgentUsageMetrics;
          executiveSummary = llmRefinement.object.executiveSummary.trim();
          suggestedTitle = llmRefinement.object.suggestedTaskTitle.trim();
          llmRefinement.object.bottleneckRecommendations.forEach((rec, idx) => {
            if (topBottlenecks[idx] && rec.trim()) {
              topBottlenecks[idx].pedagogicalRecommendation = rec.trim();
            }
          });
        } catch {
          // Mantém síntese determinística calculada sobre as tools reais
        }
      }

      const payload = ClassroomInterventionResponseSchema.parse({
        classroomId: metrics.classroomId,
        classroomName: metrics.classroomName,
        subject: primarySubject,
        overallHealthStatus,
        executiveSummary,
        topBottlenecks,
        atRiskStudents: riskData.atRiskStudents,
        suggestedTaskDraft: {
          suggestedTitle,
          suggestedSubject: primarySubject,
          suggestedTopic: primaryTopic,
          dueDateDays: 7,
          questionIds: suggestedQuestions.map((q) => q.id),
          questions: suggestedQuestions,
        },
        toolsUsed,
      });

      return {
        result: payload,
        usage,
        toolsUsed,
        model: activeModelName,
      };
    }
  );
}

/**
 * Fluxo 2: Gera um resumo executivo semanal para a gestão da escola e um rascunho
 * de comunicado pronto para publicação no mural (`announcement.service.ts`).
 */
export async function generateSchoolWeeklyDigest(
  schoolId: string,
  actor: ClassroomToolActor
): Promise<SchoolWeeklyDigestResponse> {
  if (actor.role !== Role.SCHOOL && actor.role !== Role.ADMIN) {
    throw new AppError(
      "Apenas a coordenação escolar (SCHOOL) ou administradores podem gerar o resumo semanal da instituição.",
      403
    );
  }

  if (!schoolId) {
    throw new AppError(
      "Nenhuma escola vinculada ao usuário para geração do resumo semanal.",
      400
    );
  }

  if (actor.role === Role.SCHOOL && actor.schoolId && actor.schoolId !== schoolId) {
    throw new AppError("Você não tem permissão para consultar dados de outra escola.", 403);
  }

  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: {
      id: true,
      name: true,
      classrooms: {
        select: {
          id: true,
          name: true,
          students: {
            select: {
              id: true,
              currentStreak: true,
              lastStudyDate: true,
            },
          },
        },
      },
    },
  });

  if (!school) {
    throw new AppError("Instituição de ensino não encontrada.", 404);
  }

  const modelName = getDefaultModelName();

  return trackAgentExecution<SchoolWeeklyDigestResponse>(
    {
      userId: actor.userId,
      schoolId: school.id,
      role: actor.role,
      agentName: "SchoolWeeklyDigestAgent",
      model: modelName,
    },
    async () => {
      const toolsUsed = ["aggregateSchoolMetrics", "draftSchoolAnnouncement"];

      const activeClassrooms = school.classrooms.length;
      const studentIdSet = new Set<string>();
      let atRiskStudentsCount = 0;
      const nowMs = Date.now();

      for (const room of school.classrooms) {
        for (const st of room.students) {
          if (!studentIdSet.has(st.id)) {
            studentIdSet.add(st.id);
            const daysInactive = st.lastStudyDate
              ? Math.floor(
                  (nowMs - new Date(st.lastStudyDate).getTime()) /
                    (1000 * 60 * 60 * 24)
                )
              : 99;
            if (daysInactive >= 7 || st.currentStreak === 0) {
              atRiskStudentsCount += 1;
            }
          }
        }
      }

      const studentIds = Array.from(studentIdSet);
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

      const weeklyAttemptsList =
        studentIds.length > 0
          ? await prisma.questionAttempt.findMany({
              where: {
                userId: { in: studentIds },
                createdAt: { gte: sevenDaysAgo },
              },
              select: { isCorrect: true },
            })
          : [];

      const weeklyAttempts = weeklyAttemptsList.length;
      const correctCount = weeklyAttemptsList.filter((a) => a.isCorrect).length;
      const averageAccuracyPercent =
        weeklyAttempts > 0 ? Math.round((correctCount / weeklyAttempts) * 100) : 0;

      let weeklyExecutiveSummary =
        `Resumo Semanal — ${school.name}: A instituição conta com ${activeClassrooms} turma(s) ativa(s) e ${studentIds.length} estudante(s) monitorado(s). ` +
        `Nos últimos 7 dias foram registradas ${weeklyAttempts} resoluções de questões com taxa média de acerto de ${averageAccuracyPercent}%. ` +
        `Há ${atRiskStudentsCount} estudante(s) em janela de atenção preventiva de engajamento.`;

      let highlights = [
        `${activeClassrooms} turma(s) ativa(s) com monitoramento pedagógico em tempo real`,
        `${weeklyAttempts} questões do ENEM respondidas pelos alunos nos últimos 7 dias`,
        `Taxa média institucional de acerto em ${averageAccuracyPercent}%`,
      ];

      let attentionPoints = [
        atRiskStudentsCount > 0
          ? `${atRiskStudentsCount} estudante(s) sem ofensiva ativa nos últimos 7 dias — recomendada busca ativa pelos professores titulares`
          : "Retenção e frequência semanal estáveis em todas as turmas",
        "Reforçar entregas da Oficina de Redação Nota 1000 e baterias de revisão espaçada (SM-2) antes do próximo simulado institucional",
      ];

      let announcementTitle = `Boletim da Semana ENEM — ${school.name}`;
      let announcementContent =
        `Olá, estudantes e professores da ${school.name}!\n\n` +
        `Nesta semana alcançamos ${weeklyAttempts} questões resolvidas na plataforma com média de ${averageAccuracyPercent}% de aproveitamento. ` +
        `Lembrem-se de revisar os tópicos prioritários no Cronograma Adaptativo, manter a ofensiva diária ativa e conferir as listas e redações pendentes da sua turma.\n\n` +
        `Bons estudos rumo à aprovação no ENEM!`;

      let usage: AgentUsageMetrics = { promptTokens: 0, completionTokens: 0 };
      let activeModelName = modelName;

      if (isAiConfigured()) {
        try {
          const { data: llmDigest, usedModelName } =
            await executeWithModelFallback(async ({ model, abortSignal }) =>
              generateObject({
                model,
                maxRetries: 0,
                abortSignal,
                schema: z.object({
                  weeklyExecutiveSummary: z.string().min(10),
                  highlights: z.array(z.string().min(3)).min(2).max(4),
                  attentionPoints: z.array(z.string().min(3)).min(1).max(3),
                  announcementTitle: z.string().min(5),
                  announcementContent: z.string().min(15),
                }),
                system:
                  "Você é um Diretor Pedagógico Sênior especialista em preparação para o ENEM. " +
                  "Gere um resumo executivo semanal para a coordenação da escola e um rascunho de comunicado motivador e claro para o mural da instituição.",
                prompt: JSON.stringify({
                  escola: school.name,
                  turmasAtivas: activeClassrooms,
                  totalAlunos: studentIds.length,
                  questoesNaSemana: weeklyAttempts,
                  acuraciaMedia: averageAccuracyPercent,
                  alunosEmRisco: atRiskStudentsCount,
                }),
              })
            );

          activeModelName = usedModelName;
          usage = llmDigest.usage as AgentUsageMetrics;
          weeklyExecutiveSummary = llmDigest.object.weeklyExecutiveSummary.trim();
          highlights = llmDigest.object.highlights;
          attentionPoints = llmDigest.object.attentionPoints;
          announcementTitle = llmDigest.object.announcementTitle.trim();
          announcementContent = llmDigest.object.announcementContent.trim();
        } catch {
          // Mantém síntese determinística calculada sobre os dados reais da escola
        }
      }

      const result = SchoolWeeklyDigestResponseSchema.parse({
        schoolId: school.id,
        schoolName: school.name,
        generatedAt: new Date().toISOString(),
        weeklyExecutiveSummary,
        highlights,
        attentionPoints,
        metrics: {
          activeClassrooms,
          totalStudents: studentIds.length,
          weeklyAttempts,
          averageAccuracyPercent,
          atRiskStudentsCount,
        },
        announcementDraft: {
          title: announcementTitle,
          content: announcementContent,
          targetAudience: "ALL",
        },
      });

      return {
        result,
        usage,
        toolsUsed,
        model: activeModelName,
      };
    }
  );
}
