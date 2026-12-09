import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../server";
import { prisma } from "../lib/prisma";

const RUN_SUFFIX = `sisu_e2e_${Date.now()}`;

describe("Catálogo histórico oficial SISU", () => {
  beforeAll(async () => {
    if (process.env.REQUIRE_E2E_DB !== "true") {
      throw new Error("Este teste requer o schema PostgreSQL temporário de E2E.");
    }

    await prisma.sisuCutoffHistory.createMany({
      data: [
        {
          editionYear: 2025,
          entryKey: `sisu-${RUN_SUFFIX}-2025`,
          institutionCode: `inst-${RUN_SUFFIX}`,
          institutionName: "Universidade E2E",
          institutionAcronym: "UEFS",
          campus: "Campus Central",
          city: "Feira de Santana",
          state: "BA",
          courseCode: `course-${RUN_SUFFIX}`,
          courseName: "MEDICINA",
          degree: "Bacharelado",
          shift: "Integral",
          competitionType: "A",
          competitionCode: "AC",
          competitionName: "Ampla concorrência",
          competitionKey: `competition-${RUN_SUFFIX}`,
          bonusPercent: 0,
          registrations: 100,
          cutoffScore: 580,
          sourceUrl: "https://sisu.mec.gov.br/static/pdf/sisu-2025.xlsx",
        },
        {
          editionYear: 2026,
          entryKey: `sisu-${RUN_SUFFIX}-2026`,
          institutionCode: `inst-${RUN_SUFFIX}`,
          institutionName: "Universidade E2E",
          institutionAcronym: "UEFS",
          campus: "Campus Central",
          city: "Feira de Santana",
          state: "BA",
          courseCode: `course-${RUN_SUFFIX}`,
          courseName: "MEDICINA",
          degree: "Bacharelado",
          shift: "Integral",
          competitionType: "A",
          competitionCode: "AC",
          competitionName: "Ampla concorrência",
          competitionKey: `competition-${RUN_SUFFIX}`,
          bonusPercent: 0,
          registrations: 110,
          cutoffScore: 620,
          sourceUrl: "https://sisu.mec.gov.br/static/pdf/sisu-2026.xlsx",
        },
      ],
    });
  });

  it("returns the recent cutoff and mean for the same institution, course and category", async () => {
    const response = await request(app).get(
      "/api/sisu/courses?q=MEDICINA&institution=UEFS&modality=AC&limit=5"
    );

    expect(response.status).toBe(200);
    expect(response.body.items[0]).toMatchObject({
      baseCutoffScore: 600,
      cutoffScore: 620,
      historySampleCount: 2,
      historyEditionYears: [2025, 2026],
      modality: "Ampla concorrência",
      sourceUrl: "https://sisu.mec.gov.br/static/pdf/sisu-2026.xlsx",
    });
  });
});
