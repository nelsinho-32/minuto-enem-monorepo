import { createHash } from "node:crypto";
import ExcelJS from "exceljs";
import { prisma } from "../lib/prisma";

const SISU_REPORT_INDEX_URL =
  "https://sisu.mec.gov.br/static/pdf/json_arquivos.json";
const SISU_REPORT_HOST = "sisu.mec.gov.br";
const MAX_INDEX_BYTES = 2 * 1024 * 1024;
const MAX_WORKBOOK_BYTES = 35 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 30_000;

const REQUIRED_COLUMNS = [
  "CO_IES",
  "NO_IES",
  "SG_IES",
  "NO_CAMPUS",
  "NO_MUNICIPIO_CAMPUS",
  "SG_UF_CAMPUS",
  "CO_IES_CURSO",
  "NO_CURSO",
  "DS_GRAU",
  "DS_TURNO",
  "TP_MOD_CONCORRENCIA",
  "TIPO_CONCORRENCIA",
  "DS_MOD_CONCORRENCIA",
  "NU_PERCENTUAL_BONUS",
  "NU_NOTACORTE",
  "QT_INSCRICAO",
] as const;

export interface SisuOfficialReport {
  year: number;
  name: string;
  url: string;
}

export interface SisuReportRow {
  [column: string]: unknown;
}

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function getString(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") {
    return String(value).trim();
  }
  return "";
}

function getNumber(value: unknown): number {
  if (typeof value === "number") return value;
  const text = getString(value).replace(",", ".");
  return text ? Number(text) : Number.NaN;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function collectReports(value: unknown, reports: SisuOfficialReport[]): void {
  if (Array.isArray(value)) {
    for (const item of value) collectReports(item, reports);
    return;
  }
  if (!isRecord(value)) return;

  const name = getString(value.nome);
  const description = normalizeText(getString(value.descricao));
  const url = getString(value.arquivo);
  const yearMatch = name.match(/(20\d{2})/);
  if (
    yearMatch &&
    normalizeText(name).includes("inscricoes e notas de corte") &&
    description.includes("chamada regular") &&
    url
  ) {
    const parsedUrl = new URL(url);
    if (
      parsedUrl.protocol === "https:" &&
      parsedUrl.hostname === SISU_REPORT_HOST &&
      parsedUrl.pathname.startsWith("/static/pdf/")
    ) {
      reports.push({
        year: Number(yearMatch[1]),
        name,
        url: parsedUrl.toString(),
      });
    }
  }

  for (const nested of Object.values(value)) {
    collectReports(nested, reports);
  }
}

export function selectRecentSisuReports(
  manifest: unknown,
  currentYear = new Date().getFullYear()
): SisuOfficialReport[] {
  const found: SisuOfficialReport[] = [];
  collectReports(manifest, found);
  const firstYear = Math.max(2024, currentYear - 2);
  const byYear = new Map<number, SisuOfficialReport>();

  for (const report of found) {
    if (report.year < firstYear || report.year > currentYear) continue;
    if (!byYear.has(report.year)) byYear.set(report.year, report);
  }

  return Array.from(byYear.values()).sort((left, right) => left.year - right.year);
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function normalizeSisuReportRows(
  year: number,
  sourceUrl: string,
  rows: SisuReportRow[]
) {
  return rows.flatMap((row) => {
    const institutionCode = getString(row.CO_IES);
    const institutionName = getString(row.NO_IES);
    const institutionAcronym = getString(row.SG_IES).toUpperCase();
    const campus = getString(row.NO_CAMPUS);
    const city = getString(row.NO_MUNICIPIO_CAMPUS);
    const state = getString(row.SG_UF_CAMPUS).toUpperCase();
    const courseCode = getString(row.CO_IES_CURSO);
    const courseName = getString(row.NO_CURSO);
    const degree = getString(row.DS_GRAU);
    const shift = getString(row.DS_TURNO);
    const competitionType = getString(row.TP_MOD_CONCORRENCIA);
    const competitionCode = getString(row.TIPO_CONCORRENCIA);
    const competitionName = getString(row.DS_MOD_CONCORRENCIA);
    const bonusPercent = getNumber(row.NU_PERCENTUAL_BONUS);
    const rawRegistrations = getString(row.QT_INSCRICAO);
    const registrations = rawRegistrations ? getNumber(rawRegistrations) : null;
    const cutoffScore = getNumber(row.NU_NOTACORTE);

    if (!Number.isFinite(cutoffScore) || cutoffScore <= 0 || cutoffScore > 1000) {
      return [];
    }

    const requiredValues = [
      institutionCode,
      institutionName,
      institutionAcronym,
      campus,
      city,
      state,
      courseCode,
      courseName,
      degree,
      shift,
      competitionType,
      competitionCode,
      competitionName,
    ];
    if (
      requiredValues.some((value) => !value) ||
      !Number.isFinite(bonusPercent) ||
      (registrations !== null && !Number.isFinite(registrations))
    ) {
      throw new Error(
        `Relatório SISU ${year} contém uma nota válida sem os dados de identificação obrigatórios.`
      );
    }

    const competitionKey = hash(normalizeText(competitionName));
    const entryKey = hash(
      [
        institutionCode,
        courseCode,
        normalizeText(campus),
        normalizeText(city),
        state,
        normalizeText(degree),
        normalizeText(shift),
        competitionType,
        competitionCode,
        competitionKey,
        bonusPercent,
      ].join("|")
    );

    return [
      {
        editionYear: year,
        entryKey,
        institutionCode,
        institutionName,
        institutionAcronym,
        campus,
        city,
        state,
        courseCode,
        courseName,
        degree,
        shift,
        competitionType,
        competitionCode,
        competitionName,
        competitionKey,
        bonusPercent,
        registrations: registrations === null ? null : Math.trunc(registrations),
        cutoffScore,
        sourceUrl,
      },
    ];
  });
}

async function downloadBuffer(url: string, maximumBytes: number): Promise<Buffer> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    redirect: "error",
  });
  if (!response.ok || !response.body) {
    throw new Error(`Falha ao baixar relatório SISU (${response.status}): ${url}`);
  }

  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maximumBytes) {
    throw new Error(`Arquivo SISU excede o limite de ${maximumBytes} bytes.`);
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of response.body) {
    const buffer = Buffer.from(chunk);
    totalBytes += buffer.length;
    if (totalBytes > maximumBytes) {
      throw new Error(`Arquivo SISU excede o limite de ${maximumBytes} bytes.`);
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks, totalBytes);
}

async function readWorkbookRows(buffer: Buffer): Promise<SisuReportRow[]> {
  const workbook = new ExcelJS.Workbook();
  const workbookData = Uint8Array.from(buffer).buffer;
  await workbook.xlsx.load(workbookData);
  const worksheet =
    workbook.worksheets.find((sheet) => normalizeText(sheet.name).startsWith("inscricao")) ??
    workbook.worksheets[1];
  if (!worksheet) {
    throw new Error("Relatório SISU não contém uma planilha de inscrições.");
  }

  const headerRow = worksheet.getRow(1);
  const columnByName = new Map<string, number>();
  headerRow.eachCell((cell, column) => {
    columnByName.set(cell.text.trim(), column);
  });
  const missingColumns = REQUIRED_COLUMNS.filter((column) => !columnByName.has(column));
  if (missingColumns.length > 0) {
    throw new Error(
      `Formato inesperado no relatório SISU. Colunas ausentes: ${missingColumns.join(", ")}`
    );
  }

  const rows: SisuReportRow[] = [];
  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const record: SisuReportRow = {};
    for (const column of REQUIRED_COLUMNS) {
      const cell = row.getCell(columnByName.get(column)!);
      record[column] =
        typeof cell.value === "number" || typeof cell.value === "string"
          ? cell.value
          : cell.text;
    }
    rows.push(record);
  });
  return rows;
}

export async function parseSisuWorkbook(
  buffer: Buffer,
  year: number,
  sourceUrl: string
) {
  const rows = await readWorkbookRows(buffer);
  return normalizeSisuReportRows(year, sourceUrl, rows);
}

export async function refreshSisuCutoffHistory(): Promise<{
  reportsImported: number;
  recordsImported: number;
  years: number[];
}> {
  const indexBuffer = await downloadBuffer(SISU_REPORT_INDEX_URL, MAX_INDEX_BYTES);
  let manifest: unknown;
  try {
    manifest = JSON.parse(indexBuffer.toString("utf8"));
  } catch {
    throw new Error("O índice oficial de relatórios SISU não contém JSON válido.");
  }

  const reports = selectRecentSisuReports(manifest);
  if (reports.length === 0) {
    throw new Error("Nenhum relatório recente de notas de corte foi encontrado no índice SISU.");
  }

  let recordsImported = 0;
  for (const report of reports) {
    const workbookBuffer = await downloadBuffer(report.url, MAX_WORKBOOK_BYTES);
    const rows = await parseSisuWorkbook(
      workbookBuffer,
      report.year,
      report.url
    );
    if (rows.length === 0) {
      throw new Error(`O relatório SISU ${report.year} não contém notas de corte válidas.`);
    }

    const reportRecordCount = await prisma.$transaction(
      async (transaction) => {
        await transaction.sisuCutoffHistory.deleteMany({
          where: { editionYear: report.year },
        });
        let inserted = 0;
        for (let offset = 0; offset < rows.length; offset += 1000) {
          const result = await transaction.sisuCutoffHistory.createMany({
            data: rows.slice(offset, offset + 1000),
            skipDuplicates: true,
          });
          inserted += result.count;
        }
        return inserted;
      },
      { maxWait: 15_000, timeout: 180_000 }
    );
    recordsImported += reportRecordCount;
  }

  return {
    reportsImported: reports.length,
    recordsImported,
    years: reports.map((report) => report.year),
  };
}
