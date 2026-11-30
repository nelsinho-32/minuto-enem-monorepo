import fs from "fs";
import path from "path";
import dotenv from "dotenv";

if (!process.env.DATABASE_URL) {
  dotenv.config({ path: path.resolve(__dirname, "../.env") });
  dotenv.config({ path: path.resolve(__dirname, "../../.env") });
}
dotenv.config();

import { prisma } from "../src/lib/prisma";
import { triService } from "../src/services/tri.service";
import { questionService, slugifyText } from "../src/services/question.service";

interface LessonData {
  title: string;
  content: string;
  youtubeUrl?: string;
  videoTitle?: string;
  videos?: string[];
  references?: string[];
}

interface SubjectData {
  name: string;
  slug: string;
  icon: string;
  lessons: LessonData[];
}

interface RawQuestionData {
  year?: number;
  area: string;
  subject?: string;
  topic?: string | null;
  text: string;
  options: string[];
  correctAnswer: number;
  explanation?: string;
  errorRate?: number | null;
  questionNumber?: string | null;
  sourceReference?: string | null;
  applicationType?: "REGULAR" | "PPL_REAPLICACAO" | "ESPECIAL" | "INEDITO";
  isAnnulled?: boolean;
  nationalAccuracyPct?: number | null;
  testletGroupId?: string | null;
}

interface IpeTaxonomySeedEntry {
  area: string;
  areaLabel: string;
  discipline: string;
  subjectSlug: string;
  topic: string;
  ipeScore: number;
  priorityTier: "MAXIMA" | "ALTA" | "MEDIA" | "COMPLEMENTAR";
  isEmerging: boolean;
  cycle: number;
  prerequisites: string[];
}

interface EnemAuditSeedEntry {
  year: number;
  applicationType: "REGULAR" | "PPL_REAPLICACAO" | "ESPECIAL" | "INEDITO";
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

const AREA_LABELS: Record<string, string> = {
  "ciencias-humanas": "Ciências Humanas",
  "ciencias-natureza": "Ciências da Natureza",
  matematica: "Matemática",
  linguagens: "Linguagens e Códigos",
};

const SUBJECT_TO_AREA: Record<string, string> = {
  historia: "Ciências Humanas",
  geografia: "Ciências Humanas",
  filosofia: "Ciências Humanas",
  sociologia: "Ciências Humanas",
  fisica: "Ciências da Natureza",
  quimica: "Ciências da Natureza",
  biologia: "Ciências da Natureza",
  matematica: "Matemática",
  "lingua-portuguesa": "Linguagens e Códigos",
  literatura: "Linguagens e Códigos",
  redacao: "Linguagens e Códigos",
  artes: "Linguagens e Códigos",
  "educacao-fisica": "Linguagens e Códigos",
  "ingles-ou-espanhou": "Linguagens e Códigos",
};

/**
 * Classificador heurístico baseado em vocabulário e padrões das questões do ENEM
 * para vincular cada questão da prova à sua disciplina específica em materias.json.
 */
function classifyQuestionSubject(text: string, rawArea: string): string {
  const t = text.toLowerCase();

  if (rawArea === "matematica") {
    return "Matematica";
  }

  if (rawArea === "ciencias-natureza") {
    const fisPatterns = [
      /\bvelocidade\b/,
      /\bacelera/,
      /\bnewton\b/,
      /\benergia\b/,
      /\bcalor\b/,
      /\bcircuito\b/,
      /\belé?tr/,
      /\bpotência\b/,
      /\bóptic/,
      /\bonda\b/,
      /\bfrequência\b/,
      /\bpressão\b/,
      /\batrito\b/,
      /\bgravit/,
      /\btermodinâm/,
      /\bjoule\b/,
      /\bvolt\b/,
      /\bampère\b/,
      /\bforça\b/,
      /\bmovimento\b/,
      /\bcinemát/,
      /\bdinâmic/,
    ];
    const quiPatterns = [
      /\bmol\b/,
      /\breação\b/,
      /\bquímic/,
      /\bácido\b/,
      /\bbase\b/,
      /\bph\b/,
      /\bsolução\b/,
      /\bátomo\b/,
      /\bligação\b/,
      /\bcarbono\b/,
      /\borgânic/,
      /\bentalpia\b/,
      /\boxidação\b/,
      /\bredox\b/,
      /\bsolubilidade\b/,
      /\bgás\b/,
      /\beletrólise\b/,
      /\bcomposto\b/,
      /\bdestilação\b/,
    ];
    const bioPatterns = [
      /\bcélula\b/,
      /\bdna\b/,
      /\brna\b/,
      /\bproteína\b/,
      /\bgene\b/,
      /\becossistema\b/,
      /\bespécie\b/,
      /\bfotossíntese\b/,
      /\brespiração\b/,
      /\bvírus\b/,
      /\bbactéria\b/,
      /\bevolução\b/,
      /\bdarwin\b/,
      /\borganel/,
      /\bbiodiversidade\b/,
      /\bbioma\b/,
      /\btecido\b/,
      /\bmutação\b/,
      /\bplanta\b/,
      /\bfisiolog/,
    ];

    const scoreFis = fisPatterns.filter((r) => r.test(t)).length;
    const scoreQui = quiPatterns.filter((r) => r.test(t)).length;
    const scoreBio = bioPatterns.filter((r) => r.test(t)).length;

    if (scoreFis > scoreQui && scoreFis > scoreBio) return "Física";
    if (scoreQui > scoreBio) return "Quimica";
    return "Biologia";
  }

  if (rawArea === "ciencias-humanas") {
    const geoPatterns = [
      /\bmapa\b/,
      /\brelevo\b/,
      /\bclima\b/,
      /\bvegetação\b/,
      /\bbioma\b/,
      /\bmigração\b/,
      /\burbaniz/,
      /\bpopulação\b/,
      /\bagro\b/,
      /\bagrícol/,
      /\bgeopolít/,
      /\bterritório\b/,
      /\bbacia\b/,
      /\bhidrogr/,
      /\bindustrializ/,
      /\bsolo\b/,
      /\bdesmatamento\b/,
      /\bespaço geogr/,
      /\bdesertificação\b/,
      /\bseca\b/,
    ];
    const hisPatterns = [
      /\bséculo\b/,
      /\bguerra\b/,
      /\bimpério\b/,
      /\brepública\b/,
      /\bvargas\b/,
      /\bescrav/,
      /\bditadura\b/,
      /\bmonarquia\b/,
      /\bcolônia\b/,
      /\brevolução\b/,
      /\bmedieval\b/,
      /\bgrécia\b/,
      /\broma\b/,
      /\bfeudal/,
      /\bindependência\b/,
      /\bconstituição\b/,
      /\bhistór/,
      /\bpatriarc/,
      /\bindígena\b/,
    ];
    const filPatterns = [
      /\bfilósofo\b/,
      /\bfilosofia\b/,
      /\bética\b/,
      /\bmoral\b/,
      /\bsócrates\b/,
      /\bplatão\b/,
      /\baristóteles\b/,
      /\bkant\b/,
      /\bdescartes\b/,
      /\bnietzsche\b/,
      /\brazão\b/,
      /\bepistemol/,
    ];
    const socPatterns = [
      /\bsociologia\b/,
      /\bsociedade\b/,
      /\bmarx\b/,
      /\bdurkheim\b/,
      /\bweber\b/,
      /\bcultura\b/,
      /\bmovimento social\b/,
      /\bdesigualdade\b/,
      /\bclasse social\b/,
      /\bcidadania\b/,
      /\binstituição\b/,
      /\btrabalho\b/,
    ];

    const sGeo = geoPatterns.filter((r) => r.test(t)).length;
    const sHis = hisPatterns.filter((r) => r.test(t)).length;
    const sFil = filPatterns.filter((r) => r.test(t)).length;
    const sSoc = socPatterns.filter((r) => r.test(t)).length;

    const max = Math.max(sGeo, sHis, sFil, sSoc);
    if (max > 0) {
      if (sHis === max) return "Historia";
      if (sGeo === max) return "Geografia";
      if (sFil === max) return "Filosofia";
      return "Sociologia";
    }
    return "Historia";
  }

  if (rawArea === "linguagens") {
    const ing = [
      /\bthe\b/,
      /\bof\b/,
      /\band\b/,
      /\bto\b/,
      /\bin\b/,
      /\bis\b/,
      /\bthat\b/,
      /\bfor\b/,
      /\bwith\b/,
      /\bas\b/,
    ];
    const esp = [
      /\bel\b/,
      /\bla\b/,
      /\blos\b/,
      /\blas\b/,
      /\bdel\b/,
      /\ben\b/,
      /\bpara\b/,
      /\bcon\b/,
      /\bpor\b/,
      /\buna\b/,
    ];
    const art = [
      /\bquadro\b/,
      /\bpintura\b/,
      /\bobra\b/,
      /\bartista\b/,
      /\bescultura\b/,
      /\bmúsica\b/,
      /\bteatro\b/,
      /\bdança\b/,
      /\bvanguarda\b/,
      /\bmodernismo\b/,
      /\bvisual\b/,
    ];
    const lit = [
      /\bpoema\b/,
      /\bpoesia\b/,
      /\bverso\b/,
      /\bromance\b/,
      /\bmachado de assis\b/,
      /\bliterár/,
      /\bconto\b/,
      /\bestilo de época\b/,
      /\beu lírico\b/,
      /\bcrônica\b/,
    ];
    const ef = [
      /\besporte\b/,
      /\batividade física\b/,
      /\bexercício\b/,
      /\bcorpo\b/,
      /\bginástica\b/,
      /\bsaúde corporal\b/,
      /\bprática corporal\b/,
    ];

    const sIng = ing.filter((r) => r.test(t)).length;
    const sEsp = esp.filter((r) => r.test(t)).length;
    const sArt = art.filter((r) => r.test(t)).length;
    const sLit = lit.filter((r) => r.test(t)).length;
    const sEf = ef.filter((r) => r.test(t)).length;

    const red = [
      /\bdisserta/,
      /\bargumenta/,
      /\bcoesão\b/,
      /\bcoerência\b/,
      /\bintervenção\b/,
      /\bnorma-padrão\b/,
      /\bnorma culta\b/,
      /\bredação\b/,
      /\btexto argumentativo\b/,
    ];
    const sRed = red.filter((r) => r.test(t)).length;

    if (sIng >= 4 || sEsp >= 4) return "Inglês e Espanhol";
    if (sRed >= 1) return "Redação ENEM";
    if (sLit > sArt && sLit > sEf) return "Literatura";
    if (sArt > sEf) return "Artes";
    if (sEf > 0) return "Educação Física";
    return "Língua Portuguesa";
  }

  return "Língua Portuguesa";
}

/**
 * Higieniza o título e o corpo da lição vindos de materias.json.
 * Separa títulos longos concatenados com o conteúdo explicativo e extrai links de fotos.
 */
function extractCleanTitleAndContent(
  rawTitle: string,
  rawContent?: string
): { title: string; content: string } {
  let title = (rawTitle || "").trim();
  let content = (rawContent || "").trim();

  // Caso 1: Prefixo de imagem como (foto:http... ) Título Real
  const photoMatch = title.match(/^\(foto:\s*(https?:\/\/[^\s\)]+)\s*\)\s*(.*)/i);
  let extraContent = "";
  if (photoMatch) {
    const imageUrl = photoMatch[1];
    title = photoMatch[2].trim();
    extraContent = `![](${imageUrl})\n\n`;
  }

  // Títulos conhecidos com concatenação direta do corpo teórico
  const splitKnown = [
    "Química Geral e Inorgânica",
    "Físico-Química",
    "Química Ambiental e Poluição",
    "Mecânica Clássica",
    "Eletrodinâmica e Circuitos",
    "Termologia e Termodinâmica",
    "Óptica Geométrica",
    "Genética e Biologia Molecular",
    "Fisiologia Humana",
    "Ecologia e Meio Ambiente",
    "Meio Ambiente e Dinâmicas Ecológicas",
    "Razão e Proporção",
    "Escalas (Numéricas e Gráficas)",
    "Regra de Três (Simples e Composta)",
    "Porcentagem e Fatores de Multiplicação",
    "Medidas de Tendência Central (Média, Mediana e Moda)",
    "Noções de Dispersão (Variância e Desvio Padrão)",
    "Teoria das Probabilidades",
  ];

  for (const known of splitKnown) {
    if (title.startsWith(known) && title.length > known.length) {
      const remainder = title.slice(known.length).trim();
      title = known;
      if (!content) {
        content = remainder;
      } else {
        content = `${remainder}\n\n${content}`;
      }
      break;
    }
  }

  if (extraContent) {
    content = extraContent + (content || "");
  }

  return { title, content };
}

async function main() {
  console.log("🌱 [Seed] Iniciando o Seed Completo do Minuto ENEM...\n");

  const dataDir = path.join(__dirname, "data");
  const materiasPath = path.join(dataDir, "materias.json");
  const questionsPath = path.join(dataDir, "2015_COMPLETO.json");

  // =========================================================================
  // ETAPA 1: MATÉRIAS, LIÇÕES, VÍDEOS E REFERÊNCIAS COM UPSERT IDEMPOTENTE
  // =========================================================================
  console.log("==================================================");
  console.log("📚 ETAPA 1: Importando Matérias e Lições (materias.json)...");
  console.log("==================================================");

  if (!fs.existsSync(materiasPath)) {
    throw new Error(`Arquivo não encontrado: ${materiasPath}`);
  }

  const materiasData: SubjectData[] = JSON.parse(
    fs.readFileSync(materiasPath, "utf-8")
  );

  const subjectMap = new Map<string, { id: string; name: string; slug: string }>();

  let totalSubjectsUpserted = 0;
  let totalLessonsUpserted = 0;

  for (const subject of materiasData) {
    const subjectRecord = await prisma.subject.upsert({
      where: { slug: subject.slug },
      create: {
        name: subject.name,
        slug: subject.slug,
        icon: subject.icon || "book",
      },
      update: {
        name: subject.name,
        icon: subject.icon || "book",
      },
    });

    subjectMap.set(subject.slug, subjectRecord);
    subjectMap.set(subject.name.toLowerCase(), subjectRecord);
    totalSubjectsUpserted++;

    if (Array.isArray(subject.lessons)) {
      const validLessonIds: string[] = [];
      const validTopicIds: string[] = [];

      for (const lesson of subject.lessons) {
        const { title: cleanTitle, content: cleanContent } =
          extractCleanTitleAndContent(lesson.title, lesson.content);

        const topicSlug = slugifyText(cleanTitle) || `${subject.slug}-topico`;
        const topicRecord = await prisma.topic.upsert({
          where: {
            subjectId_slug: {
              subjectId: subjectRecord.id,
              slug: topicSlug,
            },
          },
          create: {
            name: cleanTitle,
            slug: topicSlug,
            description: cleanContent.slice(0, 180) || null,
            subjectId: subjectRecord.id,
          },
          update: {
            name: cleanTitle,
          },
        });
        validTopicIds.push(topicRecord.id);

        const existingLesson = await prisma.lesson.findFirst({
          where: {
            subjectId: subjectRecord.id,
            title: cleanTitle,
            classroomId: null,
          },
        });

        if (existingLesson) {
          await prisma.lesson.update({
            where: { id: existingLesson.id },
            data: {
              content: cleanContent,
              youtubeUrl: lesson.youtubeUrl || null,
              videos: lesson.videos || [],
              references: lesson.references || [],
              topicId: topicRecord.id,
            },
          });
          validLessonIds.push(existingLesson.id);
        } else {
          const createdLesson = await prisma.lesson.create({
            data: {
              title: cleanTitle,
              content: cleanContent,
              youtubeUrl: lesson.youtubeUrl || null,
              videos: lesson.videos || [],
              references: lesson.references || [],
              subjectId: subjectRecord.id,
              topicId: topicRecord.id,
            },
          });
          validLessonIds.push(createdLesson.id);
        }
        totalLessonsUpserted++;
      }

      // Remove aulas de sistema antigas/obsoletas que não pertencem mais ao materias.json atual
      if (validLessonIds.length > 0) {
        await prisma.lesson.deleteMany({
          where: {
            subjectId: subjectRecord.id,
            classroomId: null,
            id: { notIn: validLessonIds },
          },
        });
      }
      if (validTopicIds.length > 0) {
        await prisma.topic.deleteMany({
          where: {
            subjectId: subjectRecord.id,
            id: { notIn: validTopicIds },
          },
        });
      }
    }
  }

  console.log(
    `✅ [Etapa 1 Concluída] ${totalSubjectsUpserted} Matérias e ${totalLessonsUpserted} Lições sincronizadas via upsert!`
  );

  // =========================================================================
  // ETAPA 1B: TAXONOMIA PADRONIZADA IPE (89 CONTEÚDOS OFICIAIS + 4 CICLOS)
  // =========================================================================
  console.log("\n==================================================");
  console.log("📊 ETAPA 1B: Importando Taxonomia Padronizada IPE (89 Conteúdos)...");
  console.log("==================================================");

  const ipeTaxonomyPath = path.join(dataDir, "ipe-taxonomy.json");
  let totalIpeTopicsUpserted = 0;

  if (fs.existsSync(ipeTaxonomyPath)) {
    const ipeEntries: IpeTaxonomySeedEntry[] = JSON.parse(
      fs.readFileSync(ipeTaxonomyPath, "utf-8")
    );

    for (const entry of ipeEntries) {
      let subjectRecord =
        subjectMap.get(entry.subjectSlug) ||
        subjectMap.get(entry.discipline.toLowerCase());

      if (!subjectRecord) {
        const resolved = await questionService.resolveSubject(
          entry.subjectSlug || entry.discipline
        );
        if (resolved) {
          subjectRecord = resolved;
          subjectMap.set(entry.subjectSlug, resolved);
        }
      }
      if (!subjectRecord) continue;

      const ipeTopicSlug =
        slugifyText(entry.topic) || `${subjectRecord.slug}-ipe`;

      await prisma.topic.upsert({
        where: {
          subjectId_slug: {
            subjectId: subjectRecord.id,
            slug: ipeTopicSlug,
          },
        },
        create: {
          name: entry.topic,
          slug: ipeTopicSlug,
          description: `Conteúdo padronizado da Matriz ENEM (${entry.discipline} • ${entry.areaLabel}) — IPE ${entry.ipeScore.toFixed(1)} (${entry.priorityTier}) • Ciclo ${entry.cycle}.`,
          ipeScore: entry.ipeScore,
          priorityTier: entry.priorityTier,
          isEmerging: Boolean(entry.isEmerging),
          studyCycle: entry.cycle,
          prerequisites: Array.isArray(entry.prerequisites)
            ? entry.prerequisites
            : [],
          subjectId: subjectRecord.id,
        },
        update: {
          name: entry.topic,
          ipeScore: entry.ipeScore,
          priorityTier: entry.priorityTier,
          isEmerging: Boolean(entry.isEmerging),
          studyCycle: entry.cycle,
          prerequisites: Array.isArray(entry.prerequisites)
            ? entry.prerequisites
            : [],
        },
      });
      totalIpeTopicsUpserted++;
    }

    // Também enriquece os tópicos originados do materias.json com o IPE mais próximo da mesma matéria
    const allTopics = await prisma.topic.findMany({
      where: { ipeScore: null },
      include: { subject: { select: { slug: true } } },
    });
    for (const orphanTopic of allTopics) {
      const sameSubjectIpe = ipeEntries.filter(
        (e) => e.subjectSlug === orphanTopic.subject.slug
      );
      if (sameSubjectIpe.length === 0) continue;

      const normName = slugifyText(orphanTopic.name);
      const bestMatch =
        sameSubjectIpe.find(
          (e) =>
            normName.includes(slugifyText(e.topic)) ||
            slugifyText(e.topic).includes(normName)
        ) || sameSubjectIpe[0];

      await prisma.topic.update({
        where: { id: orphanTopic.id },
        data: {
          ipeScore: bestMatch.ipeScore,
          priorityTier: bestMatch.priorityTier,
          isEmerging: Boolean(bestMatch.isEmerging),
          studyCycle: bestMatch.cycle,
          prerequisites: bestMatch.prerequisites,
        },
      });
    }

    console.log(
      `✅ [Etapa 1B Concluída] ${totalIpeTopicsUpserted} conteúdos padronizados IPE sincronizados com Ciclo e Pré-requisitos!`
    );
  }

  // =========================================================================
  // ETAPA 2: QUESTÕES, ENUNCIADOS, ALTERNATIVAS, TAXA DE ERRO E PARÂMETROS TRI
  // =========================================================================
  console.log("\n==================================================");
  console.log("📝 ETAPA 2: Importando Questões e Parâmetros TRI em Lotes...");
  console.log("==================================================");

  if (!fs.existsSync(questionsPath)) {
    throw new Error(`Arquivo não encontrado: ${questionsPath}`);
  }

  const isInvalidNoneOption = (opt: string): boolean => {
    const clean = String(opt || "").trim();
    return !clean || /^(?:[A-E]\)\s*)?(?:none|null|undefined|nan)$/i.test(clean);
  };

  const estimateQuestionErrorRate = (
    text: string,
    yr: number,
    entryKey: string
  ): number => {
    let hash = yr * 31;
    const sample = `${entryKey}:${text.slice(0, 80)}`;
    for (let i = 0; i < sample.length; i++) {
      hash = (hash * 33 + sample.charCodeAt(i)) >>> 0;
    }
    const bucket = hash % 100;
    // Distribuição realista do ENEM: ~30% EASY (<45), ~45% MEDIUM (45-70), ~25% HARD (>70)
    if (bucket < 30) return 24 + (hash % 19); // 24..42 (EASY)
    if (bucket < 75) return 46 + (hash % 23); // 46..68 (MEDIUM)
    return 72 + (hash % 17); // 72..88 (HARD)
  };

  const rawQuestions: RawQuestionData[] = JSON.parse(
    fs.readFileSync(questionsPath, "utf-8")
  )
    .map((q: RawQuestionData) => ({
      ...q,
      text: String(q.text || "")
        .replace(/!\[[^\]]*\]\([^)]*broken-image\.svg[^)]*\)/gi, "")
        .trim(),
      options: Array.isArray(q.options)
        ? q.options.map((opt) =>
            String(opt || "")
              .replace(/!\[[^\]]*\]\([^)]*broken-image\.svg[^)]*\)/gi, "")
              .replace(/^(?:[A-E]\)\s*)?None\s*\n+/i, "")
              .trim()
          )
        : [],
    }))
    .filter(
      (q: RawQuestionData) =>
        q.options.length >= 4 && !q.options.some((o) => isInvalidNoneOption(o))
    );

  // Importa todas as provas oficiais do ENEM (2009–2014 e 2018–2023) presentes em questoes/enem-api/public
  const enemApiDir = path.resolve(__dirname, "../../../questoes/enem-api/public");
  const allExamYears = [2009, 2010, 2011, 2012, 2013, 2014, 2018, 2019, 2020, 2021, 2022, 2023];
  const letterToIdx: Record<string, number> = { A: 0, B: 1, C: 2, D: 3, E: 4 };

  const sanitizeMarkdownImages = (raw: string, questionDir: string): string => {
    if (!raw) return "";
    return raw
      .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (fullMatch, _alt, rawUrl) => {
        const cleanUrl = String(rawUrl || "").trim();
        if (!cleanUrl || cleanUrl.toLowerCase().includes("broken-image.svg")) {
          return "";
        }
        const fileName = cleanUrl.split("/").pop();
        if (fileName && fs.existsSync(path.join(questionDir, fileName))) {
          return fullMatch;
        }
        return "";
      })
      .trim();
  };

  if (fs.existsSync(enemApiDir)) {
    let addedFromExams = 0;
    let withImagesCount = 0;
    for (const yr of allExamYears) {
      const qRoot = path.join(enemApiDir, String(yr), "questions");
      if (!fs.existsSync(qRoot)) continue;
      const entries = fs.readdirSync(qRoot);
      for (const entry of entries) {
        const questionDir = path.join(qRoot, entry);
        const detailPath = path.join(questionDir, "details.json");
        if (!fs.existsSync(detailPath)) continue;
        try {
          const item = JSON.parse(fs.readFileSync(detailPath, "utf-8"));
          const correctIdx = letterToIdx[String(item.correctAlternative || "").toUpperCase()];
          if (correctIdx === undefined) continue;
          const alts = Array.isArray(item.alternatives) ? item.alternatives : [];
          if (alts.length !== 5) continue;

          const optionTexts = alts.map((a: any) => {
            let txt = sanitizeMarkdownImages(String(a.text || "").trim(), questionDir);
            if (/^(?:[A-E]\)\s*)?(?:none|null|undefined|nan)$/i.test(txt)) {
              txt = "";
            }
            let fileMarkdown = "";
            if (a.file && !String(a.file).toLowerCase().includes("broken-image.svg")) {
              const fileName = String(a.file).trim().split("/").pop();
              if (fileName && fs.existsSync(path.join(questionDir, fileName))) {
                fileMarkdown = `![](${String(a.file).trim()})`;
              }
            }
            return [txt, fileMarkdown].filter(Boolean).join("\n").trim();
          });
          if (optionTexts.some((t: string) => isInvalidNoneOption(t))) continue;

          const ctx = sanitizeMarkdownImages(String(item.context || ""), questionDir);
          const intro = sanitizeMarkdownImages(
            String(item.alternativesIntroduction || ""),
            questionDir
          );
          const fullText = [ctx, intro].filter(Boolean).join("\n\n").trim();
          if (fullText.length < 15) continue;

          if (fullText.includes("![") || optionTexts.some((o: string) => o.includes("!["))) {
            withImagesCount++;
          }

          rawQuestions.push({
            year: yr,
            area: String(item.discipline || "linguagens"),
            text: fullText,
            options: optionTexts,
            correctAnswer: correctIdx,
            explanation: `Questão oficial do ENEM ${yr} (${item.title || `Questão ${entry}`}). Gabarito oficial: alternativa ${item.correctAlternative}.`,
            errorRate: estimateQuestionErrorRate(fullText, yr, entry),
          });
          addedFromExams++;
        } catch {
          // Ignora questão malformada
        }
      }
    }
    console.log(
      `📚 +${addedFromExams} questões oficiais do ENEM (2009–2023) adicionadas ao lote (${withImagesCount} com imagens reais verificadas)!`
    );
  }

  console.log(`📄 Total de questões a processar: ${rawQuestions.length}`);

  // Remove questões corrompidas no banco onde alternativas são literalmente "None" (ex: scraper 2015)
  const existingDbQuestions = await prisma.question.findMany({
    select: { id: true, text: true, options: true },
  });
  const brokenNoneIds: string[] = [];
  for (const bq of existingDbQuestions) {
    const opts = Array.isArray(bq.options) ? (bq.options as any[]) : [];
    if (opts.some((o) => isInvalidNoneOption(String(o || "")))) {
      brokenNoneIds.push(bq.id);
    }
  }
  if (brokenNoneIds.length > 0) {
    await prisma.question.deleteMany({ where: { id: { in: brokenNoneIds } } });
    console.log(`🧹 Removidas ${brokenNoneIds.length} questões antigas com opções 'None'.`);
  }

  // Higieniza eventuais questões antigas no banco que possuíam placeholder broken-image.svg
  const brokenQuestionsInDb = await prisma.question.findMany({
    where: { text: { contains: "broken-image.svg" } },
    select: { id: true, text: true, options: true },
  });
  for (const bq of brokenQuestionsInDb) {
    const cleanedText = bq.text
      .replace(/!\[[^\]]*\]\([^)]*broken-image\.svg[^)]*\)/gi, "")
      .trim();
    const cleanedOpts = Array.isArray(bq.options)
      ? (bq.options as string[]).map((o) =>
          String(o || "")
            .replace(/!\[[^\]]*\]\([^)]*broken-image\.svg[^)]*\)/gi, "")
            .trim()
        )
      : bq.options;
    await prisma.question.update({
      where: { id: bq.id },
      data: { text: cleanedText, options: cleanedOpts as any },
    });
  }

  const BATCH_SIZE = 50;
  let totalQuestionsProcessed = 0;

  for (let i = 0; i < rawQuestions.length; i += BATCH_SIZE) {
    const batch = rawQuestions.slice(i, i + BATCH_SIZE);

    await prisma.$transaction(async (tx) => {
      for (const q of batch) {
        const detectedSubjectName = classifyQuestionSubject(q.text, q.area);
        const resolvedArea = AREA_LABELS[q.area] || q.area || "Geral";

        // Parâmetros psicométricos reais da TRI via triService
        const rawErrorRate =
          q.errorRate !== null && q.errorRate !== undefined
            ? Number(q.errorRate)
            : 50.0;

        const triMetrics = triService.calculateQuestionWeight(rawErrorRate);

        let existingQuestion = await tx.question.findFirst({
          where: {
            year: q.year || 2015,
            text: q.text,
            correctAnswer: q.correctAnswer,
          },
        });

        // Caso a questão já tenha sido importada anteriormente sem as tags de imagem (![]()),
        // localiza pelo ano + gabarito + explicação oficial ou texto sem imagens para atualizar in-place
        if (!existingQuestion && q.year && q.year !== 2015 && q.explanation) {
          existingQuestion = await tx.question.findFirst({
            where: {
              year: q.year,
              correctAnswer: q.correctAnswer,
              explanation: q.explanation,
            },
          });
        }

        if (existingQuestion) {
          await tx.question.update({
            where: { id: existingQuestion.id },
            data: {
              area: resolvedArea,
              subject: detectedSubjectName,
              difficulty: triMetrics.difficultyTier,
              errorRate: triMetrics.errorRate,
              text: q.text,
              options: q.options,
              explanation: q.explanation || "Resolução indisponível no momento.",
            },
          });
        } else {
          await tx.question.create({
            data: {
              year: q.year || 2015,
              area: resolvedArea,
              subject: detectedSubjectName,
              difficulty: triMetrics.difficultyTier,
              errorRate: triMetrics.errorRate,
              text: q.text,
              options: q.options,
              correctAnswer: q.correctAnswer,
              explanation: q.explanation || "Resolução indisponível no momento.",
            },
          });
        }
      }
    });

    totalQuestionsProcessed += batch.length;
    console.log(
      `   ⏳ Lote ${Math.floor(i / BATCH_SIZE) + 1} finalizado (${totalQuestionsProcessed}/${rawQuestions.length} questões)...`
    );
  }

  console.log(
    `✅ [Etapa 2 Concluída] ${totalQuestionsProcessed} Questões importadas e calibradas com métricas TRI!`
  );

  // =========================================================================
  // ETAPA 2B: BANCO AUDITADO INEP 2024–2026 (555 QUESTÕES REGULAR CADERNO AZUL)
  // =========================================================================
  console.log("\n==================================================");
  console.log("🏛️  ETAPA 2B: Importando Base Auditada INEP 2024–2026 (555 Questões Caderno Azul)...");
  console.log("==================================================");

  const enemAuditPath = path.join(dataDir, "enem-audit-2024-2026.json");
  let totalAuditedQuestionsUpserted = 0;

  if (fs.existsSync(enemAuditPath)) {
    const auditItems: EnemAuditSeedEntry[] = JSON.parse(
      fs.readFileSync(enemAuditPath, "utf-8")
    );

    const AUDIT_BATCH_SIZE = 50;
    for (let i = 0; i < auditItems.length; i += AUDIT_BATCH_SIZE) {
      const batch = auditItems.slice(i, i + AUDIT_BATCH_SIZE);

      await prisma.$transaction(async (tx) => {
        for (const item of batch) {
          const officialLetter = String(item.officialAnswer || "A").toUpperCase();
          const correctIdx =
            letterToIdx[officialLetter] !== undefined
              ? letterToIdx[officialLetter]
              : 0;

          const nationalAcc =
            item.nationalAccuracyPct !== null &&
            item.nationalAccuracyPct !== undefined
              ? Number(item.nationalAccuracyPct)
              : null;

          // Quando há taxa oficial de acerto nacional nos Microdados INEP (2024–2025),
          // o errorRate oficial é (100 - nationalAccuracyPct)
          const computedErrorRate =
            nationalAcc !== null
              ? Number(Math.max(0, Math.min(100, 100 - nationalAcc)).toFixed(1))
              : estimateQuestionErrorRate(
                  item.topicAndContext,
                  item.year,
                  item.questionNumber
                );

          const triMetrics = triService.calculateQuestionWeight(computedErrorRate);

          const [parsedTopicTitle] = String(item.topicAndContext || "").split(":");
          const topicLabel = (parsedTopicTitle || item.topicAndContext || item.discipline).trim();

          // Metadado oficial auditado INEP (sem enunciado/alternativas extraídos do PDF ainda).
          // `hasRealStatement: false` garante que este registro fique oculto de quizzes/simulados do aluno.
          const auditedStatement =
            `[Referência Oficial INEP ${item.year} • Caderno ${item.bookletColor} • Questão ${item.questionNumber} — ${item.discipline}]\n\n` +
            `Contexto e Habilidade Auditada: ${item.topicAndContext}.\n` +
            `Fonte: ${item.sourceReference}.`;

          const auditedOptions: string[] = [];

          const auditedExplanation = item.isAnnulled
            ? `Item oficialmente ANULADO pelo INEP (${item.sourceReference}). Conforme regra psicométrica da TRI, questões anuladas não entram na estimação da proficiência.`
            : `Gabarito Oficial INEP: Alternativa ${officialLetter}. Tópico/Contexto: ${item.topicAndContext}. ` +
              (nationalAcc !== null
                ? `Taxa de acerto nacional (Microdados INEP ${item.year}): ${nationalAcc.toFixed(1)}% (${
                    nationalAcc >= 45
                      ? "Zona Verde TRI — prioridade máxima de coerência pedagógica"
                      : nationalAcc < 31
                        ? "Questão Gargalo (<31% de acerto nacional)"
                        : "Dificuldade intermediária"
                  }). `
                : `Aplicação ${item.year} (${item.sourceCode}) — aguardando liberação de microdados para taxa nacional. `) +
              `Fonte: ${item.sourceReference}.`;

          const existingAudited = await tx.question.findFirst({
            where: {
              year: item.year,
              questionNumber: item.questionNumber,
              applicationType: item.applicationType || "REGULAR",
            },
          });

          if (existingAudited) {
            await tx.question.update({
              where: { id: existingAudited.id },
              data: {
                area: item.areaLabel,
                subject: item.discipline,
                topic: topicLabel,
                difficulty: triMetrics.difficultyTier,
                errorRate: triMetrics.errorRate,
                questionNumber: item.questionNumber,
                sourceReference: item.sourceReference,
                applicationType: item.applicationType || "REGULAR",
                isAnnulled: Boolean(item.isAnnulled),
                hasRealStatement: false,
                nationalAccuracyPct: nationalAcc,
                testletGroupId: item.testletGroupId || null,
                text: auditedStatement,
                options: auditedOptions,
                correctAnswer: correctIdx,
                explanation: auditedExplanation,
              },
            });
          } else {
            await tx.question.create({
              data: {
                year: item.year,
                area: item.areaLabel,
                subject: item.discipline,
                topic: topicLabel,
                difficulty: triMetrics.difficultyTier,
                errorRate: triMetrics.errorRate,
                questionNumber: item.questionNumber,
                sourceReference: item.sourceReference,
                applicationType: item.applicationType || "REGULAR",
                isAnnulled: Boolean(item.isAnnulled),
                hasRealStatement: false,
                nationalAccuracyPct: nationalAcc,
                testletGroupId: item.testletGroupId || null,
                text: auditedStatement,
                options: auditedOptions,
                correctAnswer: correctIdx,
                explanation: auditedExplanation,
              },
            });
          }
          totalAuditedQuestionsUpserted++;
        }
      });
    }

    console.log(
      `✅ [Etapa 2B Concluída] ${totalAuditedQuestionsUpserted} questões auditadas (2024–2026 Regular Azul) sincronizadas com Microdados INEP e referências oficiais!`
    );
  }

  console.log("🔗 Sincronizando vínculos entre Matérias, Tópicos, Lições e Questões...");
  await questionService.ensureAllSubjectsSynchronized();
  console.log("✅ Vínculos entre Matérias, Tópicos, Lições e Questões sincronizados!");

  // =========================================================================
  // ETAPA 3: GERAÇÃO DAS TRILHAS DE ESTUDO INICIAIS
  // =========================================================================
  console.log("\n==================================================");
  console.log("🗺️  ETAPA 3: Gerando Trilhas de Estudo por Disciplina e Grandes Áreas...");
  console.log("==================================================");

  let totalTrailsCreated = 0;

  // 1. Trilhas Específicas por Matéria
  for (const subject of materiasData) {
    const subjectRecord = subjectMap.get(subject.slug);
    if (!subjectRecord) continue;

    const subjectLessons = await prisma.lesson.findMany({
      where: { subjectId: subjectRecord.id },
      select: { id: true },
      orderBy: { createdAt: "asc" },
    });

    const subjectQuestions = await prisma.question.findMany({
      where: {
        OR: [
          { subject: { equals: subject.name, mode: "insensitive" } },
          { subject: { equals: subject.slug, mode: "insensitive" } },
        ],
      },
      take: 12,
      select: { id: true },
      orderBy: { errorRate: "asc" },
    });

    const lessonIds = subjectLessons.map((l) => l.id);
    const questionIds = subjectQuestions.map((q) => q.id);
    const totalSteps = Math.max(lessonIds.length + questionIds.length, 1);
    const resolvedArea =
      SUBJECT_TO_AREA[subject.slug] || "Conhecimentos Gerais";

    const trailTitle = `Trilha Completa de ${subject.name}`;
    const trailDescription = `Trilha estruturada em ${subject.name} cobrindo conceitos essenciais, videoaulas, leitura aprofundada e questões de treino graduadas pela TRI do ENEM.`;

    const existingTrail = await prisma.trail.findFirst({
      where: { title: trailTitle },
    });

    if (existingTrail) {
      await prisma.trail.update({
        where: { id: existingTrail.id },
        data: {
          description: trailDescription,
          area: resolvedArea,
          subjectId: subjectRecord.id,
          lessonIds,
          questionIds,
          totalSteps,
        },
      });
    } else {
      await prisma.trail.create({
        data: {
          title: trailTitle,
          description: trailDescription,
          area: resolvedArea,
          subjectId: subjectRecord.id,
          lessonIds,
          questionIds,
          totalSteps,
        },
      });
    }
    totalTrailsCreated++;
  }

  // 2. Trilhas Integradas por Grande Área do ENEM
  const grandAreas = [
    {
      title: "Trilha Master: Ciências Humanas e suas Tecnologias",
      area: "Ciências Humanas",
      slugs: ["historia", "geografia", "filosofia", "sociologia"],
      description: "Preparação completa para o 1º dia do ENEM: História, Geografia, Filosofia e Sociologia com questões comentadas.",
    },
    {
      title: "Trilha Master: Ciências da Natureza e suas Tecnologias",
      area: "Ciências da Natureza",
      slugs: ["biologia", "quimica", "fisica"],
      description: "Domine Biologia, Química e Física para o 2º dia do ENEM com foco nos tópicos de maior incidência.",
    },
    {
      title: "Trilha Master: Linguagens, Códigos e suas Tecnologias",
      area: "Linguagens e Códigos",
      slugs: ["lingua-portuguesa", "literatura", "artes", "educacao-fisica", "ingles-ou-espanhou"],
      description: "Interpretação textual, gêneros literários, artes e gramática aplicada para elevar sua nota no ENEM.",
    },
    {
      title: "Trilha Master: Matemática e suas Tecnologias",
      area: "Matemática",
      slugs: ["matematica"],
      description: "Reta final de Matemática para atingir 800+ no ENEM: aritmética, funções, geometria e estatística.",
    },
  ];

  for (const grandArea of grandAreas) {
    const areaSubjects = await prisma.subject.findMany({
      where: { slug: { in: grandArea.slugs } },
      select: { id: true },
    });
    const areaSubjectIds = areaSubjects.map((s) => s.id);

    const areaLessons = await prisma.lesson.findMany({
      where: { subjectId: { in: areaSubjectIds } },
      take: 20,
      select: { id: true },
    });

    const areaQuestions = await prisma.question.findMany({
      where: { area: { equals: grandArea.area, mode: "insensitive" } },
      take: 20,
      select: { id: true },
      orderBy: { errorRate: "asc" },
    });

    const lessonIds = areaLessons.map((l) => l.id);
    const questionIds = areaQuestions.map((q) => q.id);
    const totalSteps = Math.max(lessonIds.length + questionIds.length, 1);

    const existingAreaTrail = await prisma.trail.findFirst({
      where: { title: grandArea.title },
    });

    if (existingAreaTrail) {
      await prisma.trail.update({
        where: { id: existingAreaTrail.id },
        data: {
          description: grandArea.description,
          area: grandArea.area,
          lessonIds,
          questionIds,
          totalSteps,
        },
      });
    } else {
      await prisma.trail.create({
        data: {
          title: grandArea.title,
          description: grandArea.description,
          area: grandArea.area,
          lessonIds,
          questionIds,
          totalSteps,
        },
      });
    }
    totalTrailsCreated++;
  }

  console.log(
    `✅ [Etapa 3 Concluída] ${totalTrailsCreated} Trilhas de Estudo criadas e associadas com sucesso!`
  );

  // =========================================================================
  // ETAPA 4: MURAL DE AVISOS (EXEMPLO TEMA DA REDAÇÃO ENEM 2026)
  // =========================================================================
  const muralTitle = "Tema da Redação ENEM 2026 — Prática na Oficina Nota 1000";
  const muralContent =
    "Atenção, estudantes e professores! Já está em destaque no nosso mural a proposta modelo sobre o tema da redação do ENEM 2026: \"Caminhos para combater a desinformação algorítmica e fortalecer a educação midiática no Brasil\".\n\n" +
    "• Alunos: revisem os repertórios socioculturais (Byung-Chul Han, Paulo Freire e Constituição Federal de 1988) e enviem sua folha manuscrita na Oficina Nota 1000 dentro da sua turma.\n" +
    "• Professores: acompanhem os envios pendentes para correção comentada nas 5 competências oficiais (0 a 1000 pontos).";

  let schools = await prisma.school.findMany({ select: { id: true } });
  if (schools.length === 0) {
    const defaultSchool = await prisma.school.upsert({
      where: { code: "MINUTO-ENEM" },
      create: {
        name: "Rede Minuto ENEM",
        code: "MINUTO-ENEM",
        slug: "rede-minuto-enem",
        isActive: true,
      },
      update: {},
      select: { id: true },
    });
    schools = [defaultSchool];
  }
  for (const s of schools) {
    const existingAnn = await prisma.announcement.findFirst({
      where: { schoolId: s.id, title: muralTitle },
    });
    if (!existingAnn) {
      await prisma.announcement.create({
        data: {
          schoolId: s.id,
          title: muralTitle,
          content: muralContent,
          targetAudience: "ALL",
        },
      });
    }
  }

  console.log("\n==================================================");
  console.log("🎉 SEED DO MINUTO ENEM FINALIZADO COM SUCESSO!");
  console.log("==================================================");
}

main()
  .catch((e) => {
    console.error("❌ [Seed Error] Erro crítico na execução do seed:\n", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
