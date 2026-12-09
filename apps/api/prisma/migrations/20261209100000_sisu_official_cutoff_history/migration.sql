CREATE TABLE "SisuCutoffHistory" (
    "id" TEXT NOT NULL,
    "editionYear" INTEGER NOT NULL,
    "entryKey" TEXT NOT NULL,
    "institutionCode" TEXT NOT NULL,
    "institutionName" TEXT NOT NULL,
    "institutionAcronym" TEXT NOT NULL,
    "campus" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "courseCode" TEXT NOT NULL,
    "courseName" TEXT NOT NULL,
    "degree" TEXT NOT NULL,
    "shift" TEXT NOT NULL,
    "competitionType" TEXT NOT NULL,
    "competitionCode" TEXT NOT NULL,
    "competitionName" TEXT NOT NULL,
    "competitionKey" TEXT NOT NULL,
    "bonusPercent" DOUBLE PRECISION NOT NULL,
    "registrations" INTEGER,
    "cutoffScore" DOUBLE PRECISION NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SisuCutoffHistory_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SisuCutoffHistory_editionYear_entryKey_key"
    ON "SisuCutoffHistory"("editionYear", "entryKey");
CREATE INDEX "SisuCutoffHistory_editionYear_idx"
    ON "SisuCutoffHistory"("editionYear");
CREATE INDEX "SisuCutoffHistory_institutionAcronym_idx"
    ON "SisuCutoffHistory"("institutionAcronym");
CREATE INDEX "SisuCutoffHistory_state_idx"
    ON "SisuCutoffHistory"("state");
CREATE INDEX "SisuCutoffHistory_courseName_idx"
    ON "SisuCutoffHistory"("courseName");
CREATE INDEX "SisuCutoffHistory_competitionKey_idx"
    ON "SisuCutoffHistory"("competitionKey");
