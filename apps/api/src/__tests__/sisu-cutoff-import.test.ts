import { describe, expect, it } from "vitest";
import {
  normalizeSisuReportRows,
  selectRecentSisuReports,
  type SisuReportRow,
} from "../services/sisu-cutoff-import.service";

const sourceUrl =
  "https://sisu.mec.gov.br/static/pdf/Portal%20Sisu_Sisu%202026.xlsx";

describe("SISU official cutoff reports", () => {
  it("selects only recent official regular-call reports from the SISU host", () => {
    const reports = selectRecentSisuReports(
      [
        {
          nome: "Sisu 2026_Inscrições e notas de corte",
          descricao: "Resultado da Chamada Regular (CR)",
          arquivo: sourceUrl,
        },
        {
          nome: "Sisu 2023/2_Inscrições e notas de corte",
          descricao: "Resultado da Chamada Regular (CR)",
          arquivo: sourceUrl,
        },
        {
          nome: "Sisu 2025_Inscrições e notas de corte",
          descricao: "Resultado da Chamada Regular (CR)",
          arquivo: "https://example.com/report.xlsx",
        },
        {
          nome: "Sisu 2025_Inscrições e notas de corte",
          descricao: "Resultado da Chamada Regular (CR)",
          arquivo: sourceUrl,
        },
      ],
      2026
    );

    expect(reports.map((report) => report.year)).toEqual([2025, 2026]);
    expect(reports[0].url).toContain("sisu.mec.gov.br");
  });

  it("normalizes official cutoffs and excludes rows without a valid score", () => {
    const rows: SisuReportRow[] = [
      {
        CO_IES: 666,
        NO_IES: "UNIVERSIDADE ESTADUAL DE FEIRA DE SANTANA",
        SG_IES: "UEFS",
        NO_CAMPUS: "Campus Feira de Santana",
        NO_MUNICIPIO_CAMPUS: "Feira de Santana",
        SG_UF_CAMPUS: "BA",
        CO_IES_CURSO: 15402,
        NO_CURSO: "LETRAS - LÍNGUA PORTUGUESA",
        DS_GRAU: "Licenciatura",
        DS_TURNO: "Integral",
        TP_MOD_CONCORRENCIA: "A",
        TIPO_CONCORRENCIA: "AC",
        DS_MOD_CONCORRENCIA: "Ampla concorrência",
        NU_PERCENTUAL_BONUS: 0,
        NU_NOTACORTE: 589.75,
        QT_INSCRICAO: 335,
      },
      {
        TIPO_CONCORRENCIA: "V1",
        DS_MOD_CONCORRENCIA: "Sem nota",
        NU_NOTACORTE: 0,
      },
    ];

    const normalized = normalizeSisuReportRows(2026, sourceUrl, rows);

    expect(normalized).toHaveLength(1);
    expect(normalized[0]).toMatchObject({
      editionYear: 2026,
      institutionAcronym: "UEFS",
      courseCode: "15402",
      competitionCode: "AC",
      competitionName: "Ampla concorrência",
      cutoffScore: 589.75,
      sourceUrl,
    });
  });
});
