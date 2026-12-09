import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import dotenv from "dotenv";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const apiDir = path.resolve(__dirname, "..");

dotenv.config({ path: path.join(apiDir, ".env") });
dotenv.config({ path: path.resolve(apiDir, "../../.env") });

const baseDbUrl = process.env.DATABASE_URL;
if (!baseDbUrl) {
  console.error("❌ [E2E Temp DB] DATABASE_URL não definida. Abortando testes de integração.");
  process.exit(1);
}

const mode = process.argv.includes("--evals")
  ? "evals"
  : process.argv.includes("--all")
    ? "all"
    : "e2e";

const tempSchema = `e2e_tmp_${Date.now()}_${process.pid}`;
const tempUrlObj = new URL(baseDbUrl);
tempUrlObj.searchParams.set("schema", tempSchema);
const tempDbUrl = tempUrlObj.toString();

function runNpx(args, env) {
  if (process.platform === "win32") {
    return spawnSync(
      process.env.ComSpec || "cmd.exe",
      ["/d", "/s", "/c", `npx.cmd ${args.join(" ")}`],
      { cwd: apiDir, env, stdio: "inherit" }
    );
  }
  return spawnSync("npx", args, { cwd: apiDir, env, stdio: "inherit" });
}
const pool = new pg.Pool({ connectionString: baseDbUrl });

let exitCode = 1;

try {
  await pool.query(`CREATE SCHEMA "${tempSchema}";`);
  console.log(`🧪 [E2E Temp DB] Schema temporário criado: ${tempSchema}`);

  const childEnv = {
    ...process.env,
    DATABASE_URL: tempDbUrl,
    REQUIRE_E2E_DB: "true",
    NODE_ENV: "test",
  };

  const migrateRes = runNpx(["prisma", "migrate", "deploy"], childEnv);

  if (migrateRes.status !== 0) {
    console.error("❌ [E2E Temp DB] Falha ao aplicar migrações Prisma no banco temporário.");
    exitCode = migrateRes.status || 1;
  } else {
    const testFiles =
      mode === "evals"
        ? ["src/__tests__/ai-agents.eval.test.ts"]
        : mode === "all"
          ? [
              "src/__tests__/integration.e2e.test.ts",
              "src/__tests__/sisu-catalog.e2e.test.ts",
              "src/__tests__/p2-governance.e2e.test.ts",
              "src/__tests__/ai-agents.eval.test.ts",
            ]
          : [
              "src/__tests__/integration.e2e.test.ts",
              "src/__tests__/sisu-catalog.e2e.test.ts",
              "src/__tests__/p2-governance.e2e.test.ts",
            ];

    const vitestRes = runNpx(["vitest", "run", ...testFiles], childEnv);

    exitCode = vitestRes.status ?? 1;
  }
} catch (err) {
  console.error("❌ [E2E Temp DB] Erro fatal ao conectar/provisionar PostgreSQL:", err);
  exitCode = 1;
} finally {
  try {
    await pool.query(`DROP SCHEMA IF EXISTS "${tempSchema}" CASCADE;`);
    console.log(`🧹 [E2E Temp DB] Schema temporário removido: ${tempSchema}`);
  } catch (cleanupErr) {
    console.warn("⚠️ [E2E Temp DB] Falha ao remover schema temporário:", cleanupErr);
  }
  await pool.end().catch(() => {});
}

process.exit(exitCode);
