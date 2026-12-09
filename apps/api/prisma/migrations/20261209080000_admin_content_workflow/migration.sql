CREATE TYPE "ContentStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

ALTER TABLE "Question"
  ALTER COLUMN "calibrationStatus" SET DEFAULT 'PEDAGOGICAL_ESTIMATE';

UPDATE "Question"
SET "calibrationStatus" = 'PEDAGOGICAL_ESTIMATE'
WHERE "paramA" IS NULL OR "paramB" IS NULL OR "paramC" IS NULL;

UPDATE "Question"
SET "errorRate" = NULL,
    "difficulty" = NULL,
    "estimatedDifficulty" = NULL
WHERE "year" BETWEEN 2009 AND 2023
  AND "questionNumber" IS NULL
  AND "sourceReference" IS NULL
  AND "nationalAccuracyPct" IS NULL
  AND "paramA" IS NULL
  AND "paramB" IS NULL
  AND "paramC" IS NULL;

UPDATE "Question"
SET "errorRate" = NULL,
    "difficulty" = NULL,
    "estimatedDifficulty" = NULL
WHERE "year" = 2026
  AND "hasRealStatement" = false
  AND "nationalAccuracyPct" IS NULL
  AND "paramA" IS NULL
  AND "paramB" IS NULL
  AND "paramC" IS NULL;

ALTER TABLE "Subject"
  ADD COLUMN "contentStatus" "ContentStatus" NOT NULL DEFAULT 'PUBLISHED',
  ADD COLUMN "draftData" JSONB,
  ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "publishedAt" TIMESTAMP(3);

ALTER TABLE "Topic"
  ADD COLUMN "contentStatus" "ContentStatus" NOT NULL DEFAULT 'PUBLISHED',
  ADD COLUMN "draftData" JSONB,
  ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "publishedAt" TIMESTAMP(3),
  ADD COLUMN "seedKey" TEXT;

ALTER TABLE "Lesson"
  ADD COLUMN "contentStatus" "ContentStatus" NOT NULL DEFAULT 'PUBLISHED',
  ADD COLUMN "draftData" JSONB,
  ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "publishedAt" TIMESTAMP(3),
  ADD COLUMN "seedKey" TEXT;

UPDATE "Topic"
SET "seedKey" = 'topic:' || "subjectId" || ':' || "slug";

UPDATE "Lesson"
SET "seedKey" = 'lesson:' || "subjectId" || ':' || "title"
WHERE "subjectId" IS NOT NULL AND "classroomId" IS NULL;

CREATE INDEX "Subject_contentStatus_sortOrder_idx"
  ON "Subject"("contentStatus", "sortOrder");
CREATE INDEX "Topic_subjectId_contentStatus_sortOrder_idx"
  ON "Topic"("subjectId", "contentStatus", "sortOrder");
CREATE INDEX "Topic_seedKey_idx" ON "Topic"("seedKey");
CREATE INDEX "Lesson_subjectId_contentStatus_sortOrder_idx"
  ON "Lesson"("subjectId", "contentStatus", "sortOrder");
CREATE INDEX "Lesson_topicId_contentStatus_sortOrder_idx"
  ON "Lesson"("topicId", "contentStatus", "sortOrder");
CREATE INDEX "Lesson_seedKey_idx" ON "Lesson"("seedKey");
