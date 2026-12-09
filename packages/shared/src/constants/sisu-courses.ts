export type EnemKnowledgeArea =
  | "Ciências da Natureza"
  | "Ciências Humanas"
  | "Linguagens e Códigos"
  | "Matemática e Tecnologias";

export interface SisuInstitution {
  sigla: string;
  name: string;
  city: string;
  state: string;
}

export interface SisuCourseDefinition {
  slug: string;
  name: string;
  degree: "Bacharelado" | "Licenciatura" | "Tecnológico";
  areaFocus: EnemKnowledgeArea;
}

export type SisuModalityCode = "AC" | "L1" | "L2" | "L5" | "L6" | "PCD";

export interface SisuModalityInfo {
  code: SisuModalityCode;
  shortLabel: string;
  label: string;
}

export const SISU_MODALITIES: SisuModalityInfo[] = [
  { code: "AC", shortLabel: "Ampla (AC)", label: "Ampla Concorrência" },
  { code: "L5", shortLabel: "Esc. Pública (L5)", label: "Escola Pública (Indep. de Renda)" },
  { code: "L1", shortLabel: "Pública + Renda (L1)", label: "Escola Pública + Baixa Renda" },
  { code: "L6", shortLabel: "Pública + PPI (L6)", label: "Escola Pública + Pretos/Pardos/Indígenas" },
  { code: "L2", shortLabel: "Pública + Renda + PPI (L2)", label: "Escola Pública + Renda + PPI" },
  { code: "PCD", shortLabel: "PcD", label: "Pessoa com Deficiência (Escola Pública)" },
];

export function getModalityInfo(code?: string | null): SisuModalityInfo {
  const normalized = (code || "AC").trim().toUpperCase();
  return SISU_MODALITIES.find((m) => m.code === normalized) || SISU_MODALITIES[0];
}

export interface SisuCutoffEntry {
  id: string;
  course: string;
  courseSlug: string;
  degree: string;
  institution: string;
  institutionName: string;
  city: string;
  state: string;
  areaFocus?: EnemKnowledgeArea;
  campus?: string;
  shift?: string;
  cutoffScore: number;
  baseCutoffScore?: number;
  historySampleCount?: number;
  historyEditionYears?: number[];
  referenceEdition: string;
  sourceUrl: string;
  modality: string;
  modalityCode?: string;
}

export interface SisuCatalogCategory {
  value: string;
  label: string;
  code: string;
}

export interface SisuCatalogInstitution {
  sigla: string;
  name: string;
  city: string;
  state: string;
}

export interface SisuCatalogCourse {
  slug: string;
  name: string;
}

export interface SisuCatalogResponse {
  total: number;
  institutions: SisuCatalogInstitution[];
  courses: SisuCatalogCourse[];
  categories: SisuCatalogCategory[];
  modalities: SisuModalityInfo[];
  states: string[];
  items: SisuCutoffEntry[];
}

export const SISU_INSTITUTIONS: SisuInstitution[] = [
  { sigla: "USP", name: "Universidade de São Paulo", city: "São Paulo", state: "SP" },
  { sigla: "UNICAMP", name: "Universidade Estadual de Campinas", city: "Campinas", state: "SP" },
  { sigla: "UFRJ", name: "Universidade Federal do Rio de Janeiro", city: "Rio de Janeiro", state: "RJ" },
  { sigla: "UFMG", name: "Universidade Federal de Minas Gerais", city: "Belo Horizonte", state: "MG" },
  { sigla: "UnB", name: "Universidade de Brasília", city: "Brasília", state: "DF" },
  { sigla: "UFRGS", name: "Universidade Federal do Rio Grande do Sul", city: "Porto Alegre", state: "RS" },
  { sigla: "UNESP", name: "Universidade Estadual Paulista", city: "São Paulo", state: "SP" },
  { sigla: "UFSC", name: "Universidade Federal de Santa Catarina", city: "Florianópolis", state: "SC" },
  { sigla: "UFPR", name: "Universidade Federal do Paraná", city: "Curitiba", state: "PR" },
  { sigla: "UNIFESP", name: "Universidade Federal de São Paulo", city: "São Paulo", state: "SP" },
  { sigla: "UFSCar", name: "Universidade Federal de São Carlos", city: "São Carlos", state: "SP" },
  { sigla: "UFF", name: "Universidade Federal Fluminense", city: "Niterói", state: "RJ" },
  { sigla: "UERJ", name: "Universidade do Estado do Rio de Janeiro", city: "Rio de Janeiro", state: "RJ" },
  { sigla: "UFPE", name: "Universidade Federal de Pernambuco", city: "Recife", state: "PE" },
  { sigla: "UFC", name: "Universidade Federal do Ceará", city: "Fortaleza", state: "CE" },
  { sigla: "UFBA", name: "Universidade Federal da Bahia", city: "Salvador", state: "BA" },
  { sigla: "UFRN", name: "Universidade Federal do Rio Grande do Norte", city: "Natal", state: "RN" },
  { sigla: "UFV", name: "Universidade Federal de Viçosa", city: "Viçosa", state: "MG" },
  { sigla: "UFJF", name: "Universidade Federal de Juiz de Fora", city: "Juiz de Fora", state: "MG" },
  { sigla: "UFES", name: "Universidade Federal do Espírito Santo", city: "Vitória", state: "ES" },
  { sigla: "UFG", name: "Universidade Federal de Goiás", city: "Goiânia", state: "GO" },
  { sigla: "UTFPR", name: "Universidade Tecnológica Federal do Paraná", city: "Curitiba", state: "PR" },
  { sigla: "UFPB", name: "Universidade Federal da Paraíba", city: "João Pessoa", state: "PB" },
  { sigla: "UFAL", name: "Universidade Federal de Alagoas", city: "Maceió", state: "AL" },
  { sigla: "UFS", name: "Universidade Federal de Sergipe", city: "São Cristóvão", state: "SE" },
  { sigla: "UFPI", name: "Universidade Federal do Piauí", city: "Teresina", state: "PI" },
  { sigla: "UFMA", name: "Universidade Federal do Maranhão", city: "São Luís", state: "MA" },
  { sigla: "UFPA", name: "Universidade Federal do Pará", city: "Belém", state: "PA" },
  { sigla: "UFAM", name: "Universidade Federal do Amazonas", city: "Manaus", state: "AM" },
  { sigla: "UFMT", name: "Universidade Federal de Mato Grosso", city: "Cuiabá", state: "MT" },
  { sigla: "UFMS", name: "Universidade Federal de Mato Grosso do Sul", city: "Campo Grande", state: "MS" },
  { sigla: "UFT", name: "Universidade Federal do Tocantins", city: "Palmas", state: "TO" },
];

export const SISU_COURSE_DEFINITIONS: SisuCourseDefinition[] = [
  { slug: "medicina", name: "Medicina", degree: "Bacharelado", areaFocus: "Ciências da Natureza" },
  { slug: "direito", name: "Direito", degree: "Bacharelado", areaFocus: "Ciências Humanas" },
  { slug: "ciencia-da-computacao", name: "Ciência da Computação", degree: "Bacharelado", areaFocus: "Matemática e Tecnologias" },
  { slug: "engenharia-de-software", name: "Engenharia de Software", degree: "Bacharelado", areaFocus: "Matemática e Tecnologias" },
  { slug: "sistemas-de-informacao", name: "Sistemas de Informação", degree: "Bacharelado", areaFocus: "Matemática e Tecnologias" },
  { slug: "engenharia-civil", name: "Engenharia Civil", degree: "Bacharelado", areaFocus: "Matemática e Tecnologias" },
  { slug: "engenharia-mecanica", name: "Engenharia Mecânica", degree: "Bacharelado", areaFocus: "Matemática e Tecnologias" },
  { slug: "engenharia-eletrica", name: "Engenharia Elétrica", degree: "Bacharelado", areaFocus: "Matemática e Tecnologias" },
  { slug: "engenharia-de-producao", name: "Engenharia de Produção", degree: "Bacharelado", areaFocus: "Matemática e Tecnologias" },
  { slug: "engenharia-quimica", name: "Engenharia Química", degree: "Bacharelado", areaFocus: "Ciências da Natureza" },
  { slug: "arquitetura-e-urbanismo", name: "Arquitetura e Urbanismo", degree: "Bacharelado", areaFocus: "Ciências Humanas" },
  { slug: "psicologia", name: "Psicologia", degree: "Bacharelado", areaFocus: "Ciências Humanas" },
  { slug: "odontologia", name: "Odontologia", degree: "Bacharelado", areaFocus: "Ciências da Natureza" },
  { slug: "enfermagem", name: "Enfermagem", degree: "Bacharelado", areaFocus: "Ciências da Natureza" },
  { slug: "biomedicina", name: "Biomedicina", degree: "Bacharelado", areaFocus: "Ciências da Natureza" },
  { slug: "farmacia", name: "Farmácia", degree: "Bacharelado", areaFocus: "Ciências da Natureza" },
  { slug: "fisioterapia", name: "Fisioterapia", degree: "Bacharelado", areaFocus: "Ciências da Natureza" },
  { slug: "nutricao", name: "Nutrição", degree: "Bacharelado", areaFocus: "Ciências da Natureza" },
  { slug: "medicina-veterinaria", name: "Medicina Veterinária", degree: "Bacharelado", areaFocus: "Ciências da Natureza" },
  { slug: "biotecnologia", name: "Biotecnologia", degree: "Bacharelado", areaFocus: "Ciências da Natureza" },
  { slug: "administracao", name: "Administração", degree: "Bacharelado", areaFocus: "Matemática e Tecnologias" },
  { slug: "ciencias-contabeis", name: "Ciências Contábeis", degree: "Bacharelado", areaFocus: "Matemática e Tecnologias" },
  { slug: "ciencias-economicas", name: "Ciências Econômicas", degree: "Bacharelado", areaFocus: "Matemática e Tecnologias" },
  { slug: "relacoes-internacionais", name: "Relações Internacionais", degree: "Bacharelado", areaFocus: "Ciências Humanas" },
  { slug: "jornalismo", name: "Jornalismo", degree: "Bacharelado", areaFocus: "Linguagens e Códigos" },
  { slug: "publicidade-e-propaganda", name: "Publicidade e Propaganda", degree: "Bacharelado", areaFocus: "Linguagens e Códigos" },
  { slug: "design", name: "Design", degree: "Bacharelado", areaFocus: "Linguagens e Códigos" },
  { slug: "pedagogia", name: "Pedagogia", degree: "Licenciatura", areaFocus: "Ciências Humanas" },
  { slug: "educacao-fisica", name: "Educação Física", degree: "Licenciatura", areaFocus: "Ciências da Natureza" },
  { slug: "historia", name: "História", degree: "Licenciatura", areaFocus: "Ciências Humanas" },
  { slug: "letras", name: "Letras", degree: "Licenciatura", areaFocus: "Linguagens e Códigos" },
  { slug: "matematica", name: "Matemática", degree: "Licenciatura", areaFocus: "Matemática e Tecnologias" },
];

// No default scores are shown until cutoff records have a verifiable source.
export const SISU_CUTOFF_CATALOG: SisuCutoffEntry[] = [];

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export interface SearchSisuCoursesParams {
  query?: string;
  institution?: string;
  course?: string;
  state?: string;
  areaFocus?: string;
  modality?: SisuModalityCode | string;
  maxCutoff?: number;
  limit?: number;
  dynamicOverrides?: Array<{
    institution: string;
    courseSlug: string;
    modality?: string;
    cutoffScore: number;
    referenceEdition: string;
    sourceUrl: string;
  }>;
}

export function searchSisuCourses(params: SearchSisuCoursesParams = {}): SisuCutoffEntry[] {
  const q = params.query ? normalizeText(params.query) : "";
  const instFilter = params.institution ? normalizeText(params.institution) : "";
  const courseFilter = params.course ? normalizeText(params.course) : "";
  const stateFilter = params.state ? params.state.trim().toUpperCase() : "";
  const areaFilter = params.areaFocus ? normalizeText(params.areaFocus) : "";
  const modInfo = getModalityInfo(params.modality);

  const mapped = (params.dynamicOverrides ?? []).flatMap((override) => {
    const modalityCode = (override.modality || "AC").trim().toUpperCase();
    const institution = SISU_INSTITUTIONS.find(
      (item) => item.sigla.toUpperCase() === override.institution.toUpperCase()
    );
    const course = SISU_COURSE_DEFINITIONS.find(
      (item) => item.slug === override.courseSlug.toLowerCase()
    );
    const modality = SISU_MODALITIES.find((item) => item.code === modalityCode);
    const referenceEdition = override.referenceEdition.trim();
    const sourceUrl = override.sourceUrl.trim();

    if (
      !institution ||
      !course ||
      !modality ||
      modality.code !== modInfo.code ||
      !referenceEdition ||
      !sourceUrl ||
      !Number.isFinite(override.cutoffScore)
    ) {
      return [];
    }

    return [
      {
        id: `${institution.sigla.toLowerCase()}-${course.slug}-${modality.code}`,
        course: course.name,
        courseSlug: course.slug,
        degree: course.degree,
        institution: institution.sigla,
        institutionName: institution.name,
        city: institution.city,
        state: institution.state,
        areaFocus: course.areaFocus,
        cutoffScore: override.cutoffScore,
        baseCutoffScore: override.cutoffScore,
        referenceEdition,
        sourceUrl,
        modality: modality.label,
        modalityCode: modality.code,
      },
    ];
  });

  const filtered = mapped.filter((entry) => {
    if (instFilter && normalizeText(entry.institution) !== instFilter) {
      return false;
    }
    if (courseFilter && normalizeText(entry.course) !== courseFilter) {
      return false;
    }
    if (stateFilter && entry.state !== stateFilter) {
      return false;
    }
    if (areaFilter && normalizeText(entry.areaFocus) !== areaFilter) {
      return false;
    }
    if (typeof params.maxCutoff === "number" && entry.cutoffScore > params.maxCutoff) {
      return false;
    }
    if (q) {
      const haystack = normalizeText(
        `${entry.course} ${entry.institution} ${entry.institutionName} ${entry.city} ${entry.state} ${entry.areaFocus}`
      );
      return haystack.includes(q);
    }
    return true;
  });

  filtered.sort((a, b) => b.cutoffScore - a.cutoffScore || a.course.localeCompare(b.course));
  return filtered.slice(0, params.limit ?? 60);
}

export function getSisuStates(): string[] {
  return Array.from(new Set(SISU_INSTITUTIONS.map((item) => item.state))).sort();
}

// ============================================================================
// INTELIGÊNCIA TRI OFICIAL (MICRODADOS INEP 2015–2025 / RELATÓRIOS 1 E 3)
// ============================================================================

export const TRI_SOURCE_BADGE = "Fonte: Microdados INEP / Análise TRI";

export type TriAreaCode = "MT" | "CN" | "CH" | "LC";

export interface EnemTriAreaScale {
  areaCode: TriAreaCode;
  label: string;
  floor2025: number;
  ceiling2025: number;
  minCeiling2015_2025: number;
  maxCeiling2015_2025: number;
  meanCeiling2015_2025: number;
  medianAt30Of45_2025: number;
  stdDev2025: number;
  hardItemsPercent: number;
  nationalAvg2025: number;
}

export const ENEM_TRI_AREA_SCALES: Record<TriAreaCode, EnemTriAreaScale> = {
  MT: {
    areaCode: "MT",
    label: "Matemática",
    floor2025: 312.6,
    ceiling2025: 980.3,
    minCeiling2015_2025: 953.0,
    maxCeiling2015_2025: 1008.3,
    meanCeiling2015_2025: 981.0,
    medianAt30Of45_2025: 769.2,
    stdDev2025: 127.6,
    hardItemsPercent: 68.5,
    nationalAvg2025: 520.0,
  },
  CN: {
    areaCode: "CN",
    label: "Ciências da Natureza",
    floor2025: 308.6,
    ceiling2025: 858.7,
    minCeiling2015_2025: 855.0,
    maxCeiling2015_2025: 886.0,
    meanCeiling2015_2025: 869.0,
    medianAt30Of45_2025: 692.4,
    stdDev2025: 94.5,
    hardItemsPercent: 42.0,
    nationalAvg2025: 500.0,
  },
  CH: {
    areaCode: "CH",
    label: "Ciências Humanas",
    floor2025: 320.8,
    ceiling2025: 856.4,
    minCeiling2015_2025: 820.0,
    maxCeiling2015_2025: 868.0,
    meanCeiling2015_2025: 847.0,
    medianAt30Of45_2025: 665.8,
    stdDev2025: 88.2,
    hardItemsPercent: 22.6,
    nationalAvg2025: 511.2,
  },
  LC: {
    areaCode: "LC",
    label: "Linguagens e Códigos",
    floor2025: 309.2,
    ceiling2025: 794.5,
    minCeiling2015_2025: 788.0,
    maxCeiling2015_2025: 826.0,
    meanCeiling2015_2025: 804.0,
    medianAt30Of45_2025: 600.6,
    stdDev2025: 71.0,
    hardItemsPercent: 12.7,
    nationalAvg2025: 532.1,
  },
};

export interface EnemNationalAverageEdition {
  year: number;
  CN: number;
  CH: number;
  LC: number;
  MT: number;
  redacao: number;
  objectiveAverage: number;
}

export const ENEM_OFFICIAL_NATIONAL_AVERAGES_2021_2025: EnemNationalAverageEdition[] = [
  { year: 2021, CN: 491.8, CH: 519.9, LC: 502.6, MT: 535.1, redacao: 613.5, objectiveAverage: 512.4 },
  { year: 2022, CN: 495.9, CH: 527.0, LC: 517.4, MT: 542.5, redacao: 618.5, objectiveAverage: 520.7 },
  { year: 2023, CN: 495.8, CH: 523.4, LC: 518.1, MT: 533.8, redacao: 617.8, objectiveAverage: 517.8 },
  { year: 2024, CN: 493.9, CH: 511.0, LC: 524.5, MT: 527.0, redacao: 624.6, objectiveAverage: 514.1 },
  { year: 2025, CN: 500.0, CH: 511.2, LC: 532.1, MT: 520.0, redacao: 580.8, objectiveAverage: 515.8 },
];

export interface TriCoherenceAlert {
  detected: boolean;
  severity: "NONE" | "WARNING" | "CRITICAL";
  title: string;
  message: string;
  greenZoneTotal: number;
  greenZoneCorrect: number;
  greenZoneMissedCount: number;
  greenZoneAccuracyPercent: number;
  hardTotal: number;
  hardCorrectCount: number;
  estimatedPenaltyPoints: number;
  sourceReference: string;
}

export function resolveTriAreaCode(areaInput?: string | null, subjectInput?: string | null): TriAreaCode {
  const raw = normalizeText(`${areaInput || ""} ${subjectInput || ""}`);
  if (
    raw === "mt" ||
    raw.includes("matemat") ||
    raw.includes("geometria") ||
    raw.includes("estatistica") ||
    raw.includes("algebra")
  ) {
    return "MT";
  }
  if (
    raw === "cn" ||
    raw.includes("natureza") ||
    raw.includes("fisica") ||
    raw.includes("quimica") ||
    raw.includes("biologia")
  ) {
    return "CN";
  }
  if (
    raw === "ch" ||
    raw.includes("humanas") ||
    raw.includes("historia") ||
    raw.includes("geografia") ||
    raw.includes("filosofia") ||
    raw.includes("sociologia")
  ) {
    return "CH";
  }
  return "LC";
}

export function getTriAreaScale(areaInput?: string | null, subjectInput?: string | null): EnemTriAreaScale {
  return ENEM_TRI_AREA_SCALES[resolveTriAreaCode(areaInput, subjectInput)];
}

/**
 * Calcula a nota TRI estimada respeitando a assimetria real de escala por área
 * documentada nos microdados do INEP (2015–2025):
 * - 0% domínio -> piso oficial 2025 da área (~308,6 a 320,8)
 * - 30/45 (66,67%) acertos consistentes -> mediana 2025 da área (769,2 em MT vs. 600,6 em LC)
 * - 100% domínio -> teto oficial 2025 da área (980,3 em MT vs. 794,5 em LC)
 */
export function calculateAsymmetricAreaTriScore(
  areaInput: string | null | undefined,
  masteryRatioInput: number,
  coherenceFactor = 1.0,
  subjectInput?: string | null
): number {
  const scale = getTriAreaScale(areaInput, subjectInput);
  const clampedMastery = Math.min(1, Math.max(0, Number(masteryRatioInput) || 0));
  const clampedCoherence = Math.min(1, Math.max(0.6, Number(coherenceFactor) || 1));

  if (clampedMastery <= 0) {
    return Number(scale.floor2025.toFixed(1));
  }

  const span = scale.ceiling2025 - scale.floor2025;
  const targetRatioAt30 = (scale.medianAt30Of45_2025 - scale.floor2025) / span;
  const gamma = Math.log(targetRatioAt30) / Math.log(30 / 45);

  const effectiveMastery = clampedMastery * clampedCoherence;
  const rawScore = scale.floor2025 + span * Math.pow(effectiveMastery, gamma);
  return Number(Math.min(scale.ceiling2025, Math.max(scale.floor2025, rawScore)).toFixed(1));
}

