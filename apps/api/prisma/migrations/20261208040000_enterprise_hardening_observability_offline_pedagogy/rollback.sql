-- Rollback para 20261208040000_enterprise_hardening_observability_offline_pedagogy
DROP TABLE IF EXISTS "StoredFileAudit" CASCADE;

ALTER TABLE "AiExecutionLog"
  DROP COLUMN IF EXISTS "cacheHit",
  DROP COLUMN IF EXISTS "errorCode",
  DROP COLUMN IF EXISTS "estimatedCostUsd";

ALTER TABLE "OfflineSyncLog"
  DROP COLUMN IF EXISTS "clientVersion",
  DROP COLUMN IF EXISTS "conflictResolved",
  DROP COLUMN IF EXISTS "resolutionStrategy";

ALTER TABLE "Question"
  DROP COLUMN IF EXISTS "calibratedAt",
  DROP COLUMN IF EXISTS "calibrationStatus",
  DROP COLUMN IF EXISTS "estimatedDifficulty",
  DROP COLUMN IF EXISTS "paramA",
  DROP COLUMN IF EXISTS "paramB",
  DROP COLUMN IF EXISTS "paramC",
  DROP COLUMN IF EXISTS "reviewNotes",
  DROP COLUMN IF EXISTS "reviewStatus",
  DROP COLUMN IF EXISTS "reviewedAt",
  DROP COLUMN IF EXISTS "reviewedById";

DROP TYPE IF EXISTS "QuestionCalibrationStatus";
DROP TYPE IF EXISTS "QuestionReviewStatus";
