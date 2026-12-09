import {
  getSisuStates,
  searchSisuCourses,
  SISU_COURSE_DEFINITIONS,
  SISU_INSTITUTIONS,
  SISU_MODALITIES,
  type SisuCatalogResponse,
} from "@minuto-enem/shared";
import { Prisma } from "@prisma/client";
import { databaseSchema, prisma } from "../lib/prisma";

const HISTORY_TABLE = Prisma.raw(
  `"${databaseSchema.replace(/"/g, '""')}"."SisuCutoffHistory"`
);
const METADATA_CACHE_MS = 60_000;

interface CatalogMetadata {
  categories: Array<{ code: string; label: string }>;
  institutions: Array<{ sigla: string; name: string; city: string; state: string }>;
  courses: Array<{ name: string }>;
}

interface HistoryAggregate {
  institutionCode: string;
  institution: string;
  institutionName: string;
  campus: string;
  city: string;
  state: string;
  course: string;
  degree: string;
  shift: string;
  modality: string;
  modalityCode: string;
  cutoffScore: number;
  baseCutoffScore: number;
  historySampleCount: number;
  historyEditionYears: number[];
  latestYear: number;
  sourceUrl: string;
}

let metadataCache: { expiresAt: number; value: CatalogMetadata } | null = null;

function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

async function getCatalogMetadata(): Promise<CatalogMetadata> {
  if (metadataCache && metadataCache.expiresAt > Date.now()) {
    return metadataCache.value;
  }

  const [categories, institutions, courses] = await Promise.all([
    prisma.$queryRaw<Array<{ code: string; label: string }>>(Prisma.sql`
      SELECT DISTINCT ON ("competitionKey")
        "competitionCode" AS "code",
        "competitionName" AS "label"
      FROM ${HISTORY_TABLE}
      ORDER BY "competitionKey", "editionYear" DESC
    `),
    prisma.$queryRaw<
      Array<{ sigla: string; name: string; city: string; state: string }>
    >(Prisma.sql`
      SELECT DISTINCT ON ("institutionCode")
        "institutionAcronym" AS "sigla",
        "institutionName" AS "name",
        "city",
        "state"
      FROM ${HISTORY_TABLE}
      ORDER BY "institutionCode", "editionYear" DESC
      LIMIT 100
    `),
    prisma.$queryRaw<Array<{ name: string }>>(Prisma.sql`
      SELECT DISTINCT ON (LOWER(TRIM("courseName")))
        "courseName" AS "name"
      FROM ${HISTORY_TABLE}
      ORDER BY LOWER(TRIM("courseName")), "editionYear" DESC
      LIMIT 200
    `),
  ]);
  const value = { categories, institutions, courses };
  metadataCache = { expiresAt: Date.now() + METADATA_CACHE_MS, value };
  return value;
}

export async function querySisuCatalog(
  query: Record<string, any> = {}
): Promise<SisuCatalogResponse> {
  const searchTerm = typeof query.q === "string" ? query.q.trim() : "";
  const institutionFilter =
    typeof query.institution === "string" ? query.institution.trim() : "";
  const courseFilter = typeof query.course === "string" ? query.course.trim() : "";
  const stateFilter =
    typeof query.state === "string" ? query.state.trim().toUpperCase() : "";
  const modalityFilter =
    typeof query.modality === "string" ? query.modality.trim() : "AC";
  const requestedLimit = Number(query.limit);
  const limit =
    Number.isFinite(requestedLimit) && requestedLimit > 0
      ? Math.min(Math.trunc(requestedLimit), 100)
      : 80;

  const filters: Prisma.Sql[] = [Prisma.sql`"cutoffScore" > 0`];
  if (searchTerm) {
    const pattern = `%${searchTerm}%`;
    filters.push(Prisma.sql`(
      "courseName" ILIKE ${pattern}
      OR "institutionName" ILIKE ${pattern}
      OR "institutionAcronym" ILIKE ${pattern}
      OR "campus" ILIKE ${pattern}
      OR "city" ILIKE ${pattern}
    )`);
  }
  if (institutionFilter) {
    filters.push(
      Prisma.sql`(
        "institutionAcronym" ILIKE ${`%${institutionFilter}%`}
        OR "institutionName" ILIKE ${`%${institutionFilter}%`}
      )`
    );
  }
  if (courseFilter) {
    filters.push(Prisma.sql`"courseName" ILIKE ${`%${courseFilter}%`}`);
  }
  if (stateFilter) {
    filters.push(Prisma.sql`"state" = ${stateFilter}`);
  }
  if (modalityFilter) {
    const selectedLegacyModality = SISU_MODALITIES.find(
      (item) =>
        item.code === modalityFilter.toUpperCase() ||
        item.label.toLowerCase() === modalityFilter.toLowerCase()
    );
    if (selectedLegacyModality) {
      filters.push(
        Prisma.sql`(
          "competitionCode" = ${selectedLegacyModality.code}
          OR LOWER("competitionName") = LOWER(${selectedLegacyModality.label})
        )`
      );
    } else {
      filters.push(
        Prisma.sql`LOWER("competitionName") = LOWER(${modalityFilter})`
      );
    }
  }

  const [historyRows, overrides, metadata] = await Promise.all([
    prisma.$queryRaw<HistoryAggregate[]>(Prisma.sql`
      SELECT
        "institutionCode",
        (ARRAY_AGG("institutionAcronym" ORDER BY "editionYear" DESC))[1] AS "institution",
        (ARRAY_AGG("institutionName" ORDER BY "editionYear" DESC))[1] AS "institutionName",
        "campus",
        "city",
        "state",
        (ARRAY_AGG("courseName" ORDER BY "editionYear" DESC))[1] AS "course",
        "degree",
        "shift",
        (ARRAY_AGG("competitionName" ORDER BY "editionYear" DESC))[1] AS "modality",
        (ARRAY_AGG("competitionCode" ORDER BY "editionYear" DESC))[1] AS "modalityCode",
        (ARRAY_AGG("cutoffScore" ORDER BY "editionYear" DESC))[1] AS "cutoffScore",
        ROUND(AVG("cutoffScore")::numeric, 2)::float8 AS "baseCutoffScore",
        COUNT(DISTINCT "editionYear")::int AS "historySampleCount",
        ARRAY_AGG(DISTINCT "editionYear" ORDER BY "editionYear") AS "historyEditionYears",
        MAX("editionYear") AS "latestYear",
        (ARRAY_AGG("sourceUrl" ORDER BY "editionYear" DESC))[1] AS "sourceUrl"
      FROM ${HISTORY_TABLE}
      WHERE ${Prisma.join(filters, " AND ")}
      GROUP BY
        "institutionCode",
        "campus",
        "city",
        "state",
        LOWER(TRIM("courseName")),
        "degree",
        "shift",
        "competitionKey",
        "bonusPercent"
      ORDER BY "baseCutoffScore" DESC, "course" ASC
      LIMIT ${limit}
    `),
    prisma.sisuCutoffOverride.findMany({
      where: { sourceUrl: { not: null } },
    }),
    getCatalogMetadata(),
  ]);

  const historyItems = historyRows.map((row) => {
    const courseSlug = slugify(row.course);
    const courseDefinition = SISU_COURSE_DEFINITIONS.find(
      (course) => course.slug === courseSlug
    );
    const latestYear = Number(row.latestYear);
    return {
      id: [
        row.institutionCode,
        courseSlug,
        slugify(row.campus),
        slugify(row.shift),
        row.modalityCode,
      ].join("-"),
      course: row.course,
      courseSlug,
      degree: row.degree,
      institution: row.institution,
      institutionName: row.institutionName,
      city: row.city,
      state: row.state,
      ...(courseDefinition ? { areaFocus: courseDefinition.areaFocus } : {}),
      campus: row.campus,
      shift: row.shift,
      cutoffScore: Number(row.cutoffScore),
      baseCutoffScore: Number(row.baseCutoffScore),
      historySampleCount: Number(row.historySampleCount),
      historyEditionYears: row.historyEditionYears.map(Number),
      referenceEdition: `SISU ${latestYear} - Chamada Regular`,
      sourceUrl: row.sourceUrl,
      modality: row.modality,
      modalityCode: row.modalityCode,
    };
  });

  const selectedLegacyModality = SISU_MODALITIES.find(
    (item) =>
      item.code === modalityFilter.toUpperCase() ||
      item.label.toLowerCase() === modalityFilter.toLowerCase()
  );
  const manualItems =
    selectedLegacyModality && overrides.length > 0
      ? searchSisuCourses({
          query: searchTerm || undefined,
          institution: institutionFilter || undefined,
          course: courseFilter || undefined,
          state: stateFilter || undefined,
          modality: selectedLegacyModality.code,
          limit,
          dynamicOverrides: overrides.map((override) => ({
            institution: override.institution,
            courseSlug: override.courseSlug,
            modality: override.modality,
            cutoffScore: override.cutoffScore,
            referenceEdition: override.referenceEdition,
            sourceUrl: override.sourceUrl ?? "",
          })),
        }).filter(
          (item) =>
            !historyItems.some(
              (official) =>
                official.institution === item.institution &&
                official.courseSlug === item.courseSlug
            )
        )
      : [];
  const items = [...historyItems, ...manualItems].slice(0, limit);

  const categories = new Map<
    string,
    { value: string; label: string; code: string }
  >();
  for (const category of metadata.categories) {
    const key = category.label.trim().toLowerCase();
    if (!categories.has(key)) {
      categories.set(key, {
        value: category.label,
        label: category.label,
        code: category.code,
      });
    }
  }
  for (const modality of SISU_MODALITIES) {
    const key = modality.label.trim().toLowerCase();
    if (!categories.has(key)) {
      categories.set(key, {
        value: modality.code,
        label: modality.label,
        code: modality.code,
      });
    }
  }

  const institutions = new Map<
    string,
    { sigla: string; name: string; city: string; state: string }
  >();
  for (const institution of metadata.institutions) {
    institutions.set(institution.sigla.toUpperCase(), institution);
  }
  for (const institution of SISU_INSTITUTIONS) {
    if (!institutions.has(institution.sigla.toUpperCase())) {
      institutions.set(institution.sigla.toUpperCase(), { ...institution });
    }
  }

  const courses = new Map<string, { slug: string; name: string }>();
  for (const course of metadata.courses) {
    courses.set(course.name.trim().toLowerCase(), {
      slug: slugify(course.name),
      name: course.name,
    });
  }
  for (const course of SISU_COURSE_DEFINITIONS) {
    if (!courses.has(course.name.toLowerCase())) {
      courses.set(course.name.toLowerCase(), {
        slug: course.slug,
        name: course.name,
      });
    }
  }

  return {
    total: items.length,
    institutions: Array.from(institutions.values()).slice(0, 100),
    courses: Array.from(courses.values()).slice(0, 200),
    categories: Array.from(categories.values()),
    modalities: SISU_MODALITIES,
    states: getSisuStates(),
    items,
  };
}
