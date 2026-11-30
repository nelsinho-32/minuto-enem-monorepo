import fs from "fs";
import path from "path";
import { embed, embedMany } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { prisma } from "../lib/prisma";
import { getAiApiKey, isAiConfigured } from "./provider";

export const GEMINI_EMBEDDING_MODEL_NAME = "text-embedding-004";
export const DETERMINISTIC_EMBEDDING_MODEL_NAME = "deterministic-l2-128d";
export const DETERMINISTIC_VECTOR_DIMENSION = 128;

export interface SimilarEnemQuestionMatch {
  id: string;
  year: number;
  questionNumber: string | null;
  area: string;
  subject: string;
  topic: string;
  difficulty: string | null;
  nationalAccuracyPct: number | null;
  isGreenZone: boolean;
  isPlayableQuestion: boolean;
  similarityScore: number;
  sourceReference: string;
  pedagogicalReason: string;
  statementPreview: string;
}

interface AuditedQuestionRecord {
  year: number;
  applicationType: string;
  bookletColor: string;
  questionNumber: string;
  area: string;
  areaLabel: string;
  discipline: string;
  officialAnswer: string;
  isAnnulled: boolean;
  topicAndContext: string;
  nationalAccuracyPct: number | null;
  testletGroupId: string | null;
  sourceCode: string;
  sourceReference: string;
}

let cachedAuditedQuestions: AuditedQuestionRecord[] | null = null;
const geminiEmbeddingCache = new Map<string, number[]>();

function loadAuditedQuestionsDataset(): AuditedQuestionRecord[] {
  if (cachedAuditedQuestions) {
    return cachedAuditedQuestions;
  }

  const candidatePaths = [
    path.resolve(__dirname, "../../prisma/data/enem-audit-2024-2026.json"),
    path.resolve(process.cwd(), "apps/api/prisma/data/enem-audit-2024-2026.json"),
    path.resolve(process.cwd(), "prisma/data/enem-audit-2024-2026.json"),
  ];

  for (const p of candidatePaths) {
    if (fs.existsSync(p)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(p, "utf-8"));
        if (Array.isArray(parsed) && parsed.length > 0) {
          cachedAuditedQuestions = parsed as AuditedQuestionRecord[];
          return cachedAuditedQuestions;
        }
      } catch {
        // Prossegue para o próximo candidato
      }
    }
  }

  cachedAuditedQuestions = [];
  return cachedAuditedQuestions;
}

function normalizeSemanticTokens(text: string): string[] {
  const stopWords = new Set([
    "para",
    "como",
    "sobre",
    "entre",
    "pelo",
    "pela",
    "uma",
    "uns",
    "dos",
    "das",
    "nos",
    "nas",
    "com",
    "sem",
    "mais",
    "menos",
    "questao",
    "enem",
    "caderno",
    "azul",
    "item",
    "texto",
  ]);

  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 3 && !stopWords.has(token));
}

/**
 * Gera um vetor de embedding determinístico normalizado em L2 (dimensão 128)
 * combinando unigramas, bigramas e trigramas de caracteres (Feature Hashing).
 */
export function computeDeterministicEmbedding(
  text: string,
  dimension = DETERMINISTIC_VECTOR_DIMENSION
): number[] {
  const vec = new Array<number>(dimension).fill(0);
  const tokens = normalizeSemanticTokens(text);

  if (tokens.length === 0) {
    vec[0] = 1;
    return vec;
  }

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    let h1 = 2166136261;
    for (let c = 0; c < token.length; c++) {
      h1 ^= token.charCodeAt(c);
      h1 = Math.imul(h1, 16777619);
    }
    const idx1 = Math.abs(h1) % dimension;
    const sign1 = (h1 & 1) === 0 ? 1 : -1;
    vec[idx1] += sign1 * 2.0;

    for (let c = 0; c <= token.length - 3; c++) {
      const trigram = token.slice(c, c + 3);
      let h2 = 5381;
      for (let k = 0; k < trigram.length; k++) {
        h2 = (h2 * 33) ^ trigram.charCodeAt(k);
      }
      const idx2 = Math.abs(h2) % dimension;
      vec[idx2] += 0.75;
    }

    if (i + 1 < tokens.length) {
      const bigram = `${token}_${tokens[i + 1]}`;
      let h3 = 0;
      for (let k = 0; k < bigram.length; k++) {
        h3 = Math.imul(31, h3) + bigram.charCodeAt(k);
      }
      const idx3 = Math.abs(h3) % dimension;
      vec[idx3] += 1.5;
    }
  }

  let normSq = 0;
  for (const v of vec) {
    normSq += v * v;
  }
  const norm = Math.sqrt(normSq) || 1;
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

/**
 * Calcula a similaridade de cosseno entre dois vetores numéricos no intervalo [-1, 1].
 */
export function cosineSimilarity(vecA: number[], vecB: number[]): number {
  const len = Math.min(vecA.length, vecB.length);
  if (len === 0) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    const a = vecA[i] || 0;
    const b = vecB[i] || 0;
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (!denom) return 0;
  return Number((dot / denom).toFixed(4));
}

/**
 * Gera um embedding semântico usando `text-embedding-004` do Google Gemini quando configurado,
 * ou retorna o vetor determinístico L2 como fallback imediato.
 */
export async function generateSemanticEmbedding(text: string): Promise<{
  embedding: number[];
  model: string;
  provider: "google-gemini-embedding" | "deterministic-l2-fallback";
}> {
  if (isAiConfigured()) {
    try {
      const apiKey = getAiApiKey("google");
      if (apiKey) {
        const google = createGoogleGenerativeAI({ apiKey });
        const embeddingModel = google.textEmbeddingModel(
          GEMINI_EMBEDDING_MODEL_NAME
        );
        const { embedding } = await embed({
          model: embeddingModel,
          value: text,
        });
        if (Array.isArray(embedding) && embedding.length > 0) {
          return {
            embedding,
            model: GEMINI_EMBEDDING_MODEL_NAME,
            provider: "google-gemini-embedding",
          };
        }
      }
    } catch {
      // Fallback para o vetor determinístico caso a API externa oscile
    }
  }

  return {
    embedding: computeDeterministicEmbedding(text),
    model: DETERMINISTIC_EMBEDDING_MODEL_NAME,
    provider: "deterministic-l2-fallback",
  };
}

/**
 * Gera embeddings em lote via `text-embedding-004` com cache em memória por chave.
 * Retorna mapa chave -> vetor apenas quando o Gemini responde com sucesso.
 */
async function batchGenerateGeminiEmbeddings(
  items: Array<{ key: string; text: string }>
): Promise<Map<string, number[]> | null> {
  if (!isAiConfigured() || items.length === 0) {
    return null;
  }

  const apiKey = getAiApiKey("google");
  if (!apiKey) return null;

  const missing = items.filter((item) => !geminiEmbeddingCache.has(item.key));

  if (missing.length > 0) {
    try {
      const google = createGoogleGenerativeAI({ apiKey });
      const embeddingModel = google.textEmbeddingModel(
        GEMINI_EMBEDDING_MODEL_NAME
      );
      const { embeddings } = await embedMany({
        model: embeddingModel,
        values: missing.map((m) => m.text.slice(0, 1500)),
      });
      missing.forEach((m, idx) => {
        const vec = embeddings[idx];
        if (Array.isArray(vec) && vec.length > 0) {
          geminiEmbeddingCache.set(m.key, vec);
        }
      });
    } catch {
      return null;
    }
  }

  const result = new Map<string, number[]>();
  for (const item of items) {
    const vec = geminiEmbeddingCache.get(item.key);
    if (!vec) return null;
    result.set(item.key, vec);
  }
  return result;
}

/**
 * Recomenda questões oficiais do ENEM semanticamente similares à questão ou tópico
 * em que o aluno teve dificuldade. Prioriza questões jogáveis (`hasRealStatement: true`)
 * com ID real no PostgreSQL e usa `text-embedding-004` quando disponível.
 */
export async function findSimilarEnemQuestions(params: {
  questionId?: string;
  queryText?: string;
  subject?: string;
  topic?: string;
  limit?: number;
  preferGreenZone?: boolean;
}): Promise<{
  referenceSummary: string;
  embeddingModel: string;
  matches: SimilarEnemQuestionMatch[];
}> {
  const limit = Math.min(Math.max(Number(params.limit) || 3, 1), 8);

  let targetSubject = (params.subject || "").trim();
  let targetTopic = (params.topic || "").trim();
  let targetText = (params.queryText || "").trim();
  const excludedId = params.questionId || "";

  if (params.questionId) {
    try {
      const dbQuestion = await prisma.question.findUnique({
        where: { id: params.questionId },
        select: {
          id: true,
          subject: true,
          topic: true,
          text: true,
        },
      });
      if (dbQuestion) {
        targetSubject = targetSubject || dbQuestion.subject;
        targetTopic = targetTopic || dbQuestion.topic || dbQuestion.subject;
        targetText =
          targetText ||
          `${dbQuestion.subject} ${dbQuestion.topic || ""} ${dbQuestion.text}`;
      }
    } catch {
      // Prossegue com a base auditada local se o banco estiver offline
    }
  }

  const compositeQuery =
    [targetSubject, targetTopic, targetText].filter(Boolean).join(" ").trim() ||
    "Interpretação de Texto e Matemática ENEM";

  const candidates: Array<{
    id: string;
    year: number;
    questionNumber: string | null;
    area: string;
    subject: string;
    topic: string;
    difficulty: string | null;
    nationalAccuracyPct: number | null;
    isPlayableQuestion: boolean;
    sourceReference: string;
    textForEmbedding: string;
    statementPreview: string;
  }> = [];

  try {
    const dbCandidates = await prisma.question.findMany({
      where: {
        isAnnulled: false,
        hasRealStatement: true,
        ...(excludedId ? { id: { not: excludedId } } : {}),
        ...(targetSubject
          ? { subject: { contains: targetSubject, mode: "insensitive" } }
          : {}),
      },
      take: 40,
      orderBy: { year: "desc" },
      select: {
        id: true,
        year: true,
        questionNumber: true,
        area: true,
        subject: true,
        topic: true,
        difficulty: true,
        nationalAccuracyPct: true,
        errorRate: true,
        sourceReference: true,
        text: true,
      },
    });

    for (const q of dbCandidates) {
      const natAcc =
        q.nationalAccuracyPct !== null && q.nationalAccuracyPct !== undefined
          ? Number(q.nationalAccuracyPct)
          : q.errorRate !== null && q.errorRate !== undefined
          ? Number((100 - Number(q.errorRate)).toFixed(1))
          : null;

      candidates.push({
        id: q.id,
        year: q.year,
        questionNumber: q.questionNumber || null,
        area: q.area,
        subject: q.subject,
        topic: q.topic || q.subject,
        difficulty: q.difficulty || "MEDIUM",
        nationalAccuracyPct: natAcc,
        isPlayableQuestion: true,
        sourceReference:
          q.sourceReference ||
          `ENEM ${q.year} (Banco Oficial Minuto ENEM)`,
        textForEmbedding: `${q.subject} ${q.topic || ""} ${q.text}`,
        statementPreview: q.text.slice(0, 220),
      });
    }
  } catch {
    // Fallback para o dataset auditado JSON se o banco não estiver acessível
  }

  // Se houver poucos itens jogáveis no banco, complementa com referências auditadas INEP 2024–2026
  if (candidates.length < limit) {
    const auditedDataset = loadAuditedQuestionsDataset();
    for (const item of auditedDataset) {
      if (item.isAnnulled) continue;
      const syntheticId = `audit-${item.year}-${item.questionNumber}`;
      if (syntheticId === excludedId) continue;

      if (
        targetSubject &&
        !item.discipline.toLowerCase().includes(targetSubject.toLowerCase()) &&
        !targetSubject.toLowerCase().includes(item.discipline.toLowerCase())
      ) {
        if (candidates.length >= 25) continue;
      }

      const [topicHead] = item.topicAndContext.split(":");
      const difficulty =
        item.nationalAccuracyPct !== null
          ? item.nationalAccuracyPct >= 45
            ? "EASY"
            : item.nationalAccuracyPct >= 31
            ? "MEDIUM"
            : "HARD"
          : "MEDIUM";

      candidates.push({
        id: syntheticId,
        year: item.year,
        questionNumber: item.questionNumber,
        area: item.areaLabel,
        subject: item.discipline,
        topic: (topicHead || item.topicAndContext).trim(),
        difficulty,
        nationalAccuracyPct: item.nationalAccuracyPct,
        isPlayableQuestion: false,
        sourceReference: item.sourceReference,
        textForEmbedding: `${item.discipline} ${item.areaLabel} ${item.topicAndContext}`,
        statementPreview: `[Referência INEP ${item.year} • Q.${item.questionNumber} Caderno Azul] ${item.topicAndContext}`,
      });
    }
  }

  // Tenta usar o modelo real `text-embedding-004` do Gemini nos top candidatos; senão, usa L2 determinístico
  const topCandidatesForEmbedding = candidates.slice(0, 25);
  let activeModelName = DETERMINISTIC_EMBEDDING_MODEL_NAME;
  let queryVec = computeDeterministicEmbedding(compositeQuery);
  let geminiCandidateVecs: Map<string, number[]> | null = null;

  const queryEmbed = await generateSemanticEmbedding(compositeQuery);
  if (queryEmbed.provider === "google-gemini-embedding") {
    const batchMap = await batchGenerateGeminiEmbeddings(
      topCandidatesForEmbedding.map((c) => ({
        key: c.id,
        text: c.textForEmbedding,
      }))
    );
    if (batchMap) {
      queryVec = queryEmbed.embedding;
      geminiCandidateVecs = batchMap;
      activeModelName = GEMINI_EMBEDDING_MODEL_NAME;
    }
  }

  const poolToScore = geminiCandidateVecs
    ? topCandidatesForEmbedding
    : candidates;

  const scored: SimilarEnemQuestionMatch[] = poolToScore.map((cand) => {
    const candVec =
      geminiCandidateVecs?.get(cand.id) ||
      computeDeterministicEmbedding(cand.textForEmbedding);
    const rawCos = cosineSimilarity(queryVec, candVec);

    const sameSubjectBonus =
      targetSubject &&
      cand.subject.toLowerCase().includes(targetSubject.toLowerCase())
        ? 0.18
        : 0;
    const sameTopicBonus =
      targetTopic &&
      cand.textForEmbedding.toLowerCase().includes(targetTopic.toLowerCase())
        ? 0.15
        : 0;
    const isGreenZone =
      cand.nationalAccuracyPct !== null && cand.nationalAccuracyPct >= 45;
    const greenZoneBonus = params.preferGreenZone && isGreenZone ? 0.08 : 0;
    const playableBonus = cand.isPlayableQuestion ? 0.05 : 0;

    const similarityScore = Number(
      Math.min(
        0.99,
        Math.max(
          0.15,
          (rawCos + 1) / 2 +
            sameSubjectBonus +
            sameTopicBonus +
            greenZoneBonus +
            playableBonus
        )
      ).toFixed(3)
    );

    const pedagogicalReason = isGreenZone
      ? `Mesma habilidade cognitiva em ${cand.subject} (${cand.topic}) na Zona Verde TRI (${cand.nationalAccuracyPct}% de acerto nacional) — ideal para blindar coerência pedagógica.`
      : `Mesmo padrão de cobrança em ${cand.subject} (${cand.topic}) no ENEM ${cand.year} (${cand.sourceReference}).`;

    return {
      id: cand.id,
      year: cand.year,
      questionNumber: cand.questionNumber,
      area: cand.area,
      subject: cand.subject,
      topic: cand.topic,
      difficulty: cand.difficulty,
      nationalAccuracyPct: cand.nationalAccuracyPct,
      isGreenZone,
      isPlayableQuestion: cand.isPlayableQuestion,
      similarityScore,
      sourceReference: cand.sourceReference,
      pedagogicalReason,
      statementPreview: cand.statementPreview,
    };
  });

  scored.sort((a, b) => {
    if (a.isPlayableQuestion !== b.isPlayableQuestion) {
      return a.isPlayableQuestion ? -1 : 1;
    }
    return b.similarityScore - a.similarityScore || b.year - a.year;
  });

  const uniqueMatches: SimilarEnemQuestionMatch[] = [];
  const seenPreviews = new Set<string>();
  for (const item of scored) {
    const key = `${item.year}-${item.questionNumber || item.statementPreview.slice(0, 60)}`;
    if (!seenPreviews.has(key)) {
      seenPreviews.add(key);
      uniqueMatches.push(item);
      if (uniqueMatches.length >= limit) break;
    }
  }

  return {
    referenceSummary: `Busca semântica vetorial (${activeModelName}) para "${compositeQuery.slice(0, 90)}"`,
    embeddingModel: activeModelName,
    matches: uniqueMatches,
  };
}
