-- Idempotent reconciliation migration generated via Prisma Migrate Diff

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "QuestionReviewStatus" AS ENUM ('PENDING_REVIEW', 'APPROVED', 'REJECTED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "QuestionCalibrationStatus" AS ENUM ('OFFICIAL_INEP', 'PEDAGOGICAL_ESTIMATE');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AlterTable
DO $$ BEGIN
  ALTER TABLE "AiExecutionLog" ADD COLUMN IF NOT EXISTS "cacheHit" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "errorCode" TEXT,
ADD COLUMN IF NOT EXISTS "estimatedCostUsd" DOUBLE PRECISION NOT NULL DEFAULT 0;
EXCEPTION
  WHEN duplicate_column OR duplicate_object OR undefined_object OR undefined_column THEN NULL;
END $$;

-- AlterTable
DO $$ BEGIN
  ALTER TABLE "OfflineSyncLog" ADD COLUMN IF NOT EXISTS "clientVersion" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN IF NOT EXISTS "conflictResolved" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "resolutionStrategy" TEXT;
EXCEPTION
  WHEN duplicate_column OR duplicate_object OR undefined_object OR undefined_column THEN NULL;
END $$;

-- AlterTable
DO $$ BEGIN
  ALTER TABLE "Question" ADD COLUMN IF NOT EXISTS "calibratedAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "calibrationStatus" "QuestionCalibrationStatus" NOT NULL DEFAULT 'OFFICIAL_INEP',
ADD COLUMN IF NOT EXISTS "estimatedDifficulty" TEXT,
ADD COLUMN IF NOT EXISTS "paramA" DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS "paramB" DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS "paramC" DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS "reviewNotes" TEXT,
ADD COLUMN IF NOT EXISTS "reviewStatus" "QuestionReviewStatus" NOT NULL DEFAULT 'APPROVED',
ADD COLUMN IF NOT EXISTS "reviewedAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "reviewedById" TEXT;
EXCEPTION
  WHEN duplicate_column OR duplicate_object OR undefined_object OR undefined_column THEN NULL;
END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "StoredFileAudit" (
    "id" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "fileUrl" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "subfolder" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "uploadedById" TEXT,
    "scanStatus" TEXT NOT NULL DEFAULT 'CLEAN',
    "isOrphan" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "StoredFileAudit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "StoredFileAudit_storageKey_key" ON "StoredFileAudit"("storageKey");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "StoredFileAudit_uploadedById_idx" ON "StoredFileAudit"("uploadedById");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "StoredFileAudit_sha256_idx" ON "StoredFileAudit"("sha256");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "StoredFileAudit_isOrphan_createdAt_idx" ON "StoredFileAudit"("isOrphan", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AiExecutionLog_status_idx" ON "AiExecutionLog"("status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AiExecutionLog_cacheHit_idx" ON "AiExecutionLog"("cacheHit");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Question_calibrationStatus_idx" ON "Question"("calibrationStatus");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Question_reviewStatus_idx" ON "Question"("reviewStatus");
