#!/usr/bin/env node
/**
 * Lint estático sem dependências externas para o monorepo.
 *
 * Regras (modo "catraca"/ratchet — impede NOVOS débitos sem quebrar o legado):
 *  1. `no-explicit-any`: o total de `as any`, `: any` e `<any>` por arquivo não pode
 *     ultrapassar o baseline versionado em `scripts/lint-baseline.json`.
 *  2. `max-lines`: arquivos .ts/.tsx não podem passar de 800 linhas (exceto os listados
 *     no baseline, que não podem crescer).
 *  3. `no-merge-markers`: bloqueia marcadores de conflito (<<<<<<<, >>>>>>>).
 *  4. `format`: sem tabs em indentação, sem espaços no fim de linha e sem BOM.
 *
 * Uso:
 *   node scripts/lint-monorepo.mjs                 # todos os escopos
 *   node scripts/lint-monorepo.mjs --scope=api     # apps/api
 *   node scripts/lint-monorepo.mjs --scope=web     # apps/web
 *   node scripts/lint-monorepo.mjs --format-only
 *   node scripts/lint-monorepo.mjs --update-baseline   # reescreve o baseline (após reduzir débitos)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const baselinePath = path.join(__dirname, "lint-baseline.json");

const args = process.argv.slice(2);
const scopeArg = args.find((a) => a.startsWith("--scope="))?.split("=")[1] || "all";
const formatOnly = args.includes("--format-only");
const updateBaseline = args.includes("--update-baseline");

const SCOPES = {
  api: ["apps/api/src", "apps/api/scripts"],
  web: ["apps/web/src"],
  shared: ["packages/shared/src"],
};
const scopeDirs =
  scopeArg === "all" ? Object.values(SCOPES).flat() : SCOPES[scopeArg] || [];

if (scopeDirs.length === 0) {
  console.error(`Escopo inválido: ${scopeArg}`);
  process.exit(2);
}

const MAX_LINES = 800;
const EXTENSIONS = new Set([".ts", ".tsx", ".mjs"]);
const IGNORED_DIRS = new Set(["node_modules", "dist", ".expo", ".turbo", "assets"]);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (EXTENSIONS.has(path.extname(entry.name))) out.push(full);
  }
  return out;
}

const ANY_REGEX = /\bas any\b|:\s*any\b|<any>|\bany\[\]/g;

const baseline = fs.existsSync(baselinePath)
  ? JSON.parse(fs.readFileSync(baselinePath, "utf8"))
  : { any: {}, lines: {} };

const files = scopeDirs.flatMap((d) => walk(path.join(root, d)));
const errors = [];
const nextBaseline = { any: {}, lines: {} };

for (const file of files) {
  const rel = path.relative(root, file).split(path.sep).join("/");
  const text = fs.readFileSync(file, "utf8");
  const lines = text.split(/\r?\n/);

  // 4. formato
  if (text.charCodeAt(0) === 0xfeff) errors.push(`${rel}: BOM no início do arquivo`);
  lines.forEach((line, i) => {
    if (/^\t+/.test(line)) errors.push(`${rel}:${i + 1}: indentação com TAB`);
    if (/[ \t]+$/.test(line) && line.trim() !== "" && !line.trimStart().startsWith("*"))
      errors.push(`${rel}:${i + 1}: espaços no fim da linha`);
  });

  if (formatOnly) continue;

  // 3. marcadores de merge
  lines.forEach((line, i) => {
    if (/^(<{7}|>{7})\s/.test(line)) errors.push(`${rel}:${i + 1}: marcador de conflito de merge`);
  });

  // 1. no-explicit-any (catraca)
  const anyCount = (text.match(ANY_REGEX) || []).length;
  if (anyCount > 0) nextBaseline.any[rel] = anyCount;
  const allowedAny = baseline.any[rel] ?? 0;
  if (anyCount > allowedAny) {
    errors.push(
      `${rel}: ${anyCount} usos de 'any' (permitido: ${allowedAny}). Use tipos Zod/unknown em vez de novos 'any'.`
    );
  }

  // 2. max-lines (catraca)
  if (lines.length > MAX_LINES) nextBaseline.lines[rel] = lines.length;
  const allowedLines = Math.max(MAX_LINES, baseline.lines[rel] ?? 0);
  if (lines.length > allowedLines) {
    errors.push(
      `${rel}: ${lines.length} linhas (máximo ${allowedLines}). Divida por caso de uso/feature module.`
    );
  }
}

if (updateBaseline) {
  fs.writeFileSync(baselinePath, JSON.stringify(nextBaseline, null, 2) + "\n", "utf8");
  console.log(`Baseline atualizado: ${Object.keys(nextBaseline.any).length} arquivos com any, ${Object.keys(nextBaseline.lines).length} acima de ${MAX_LINES} linhas.`);
  process.exit(0);
}

if (errors.length > 0) {
  console.error(`✖ Lint falhou com ${errors.length} problema(s):`);
  for (const e of errors.slice(0, 200)) console.error("  - " + e);
  process.exit(1);
}

console.log(`✔ Lint OK (${files.length} arquivos, escopo=${scopeArg}${formatOnly ? ", formato" : ""}).`);
