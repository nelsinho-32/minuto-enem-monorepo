import "dotenv/config";
import { closePrismaConnection } from "../lib/prisma";
import { refreshSisuCutoffHistory } from "../services/sisu-cutoff-import.service";

async function main(): Promise<void> {
  const result = await refreshSisuCutoffHistory();
  console.info(
    `Importação SISU concluída: ${result.recordsImported} registros em ${result.reportsImported} relatórios (${result.years.join(", ")}).`
  );
}

main()
  .catch((error: unknown) => {
    console.error("Falha ao importar relatórios oficiais do SISU:", error);
    process.exitCode = 1;
  })
  .finally(() => closePrismaConnection());
