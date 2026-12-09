DROP TABLE IF EXISTS "SupportAccessGrant";
DROP TABLE IF EXISTS "GuardianLink";
DROP TABLE IF EXISTS "InterventionNote";
DROP TABLE IF EXISTS "InterventionCase";
DROP TABLE IF EXISTS "QuestionRevisionLog";
DROP TYPE IF EXISTS "InterventionStatus";
ALTER TABLE "Question" DROP COLUMN IF EXISTS "isAiGenerated";
ALTER TABLE "School"
  DROP COLUMN IF EXISTS "maxStudents",
  DROP COLUMN IF EXISTS "maxTeachers",
  DROP COLUMN IF EXISTS "featureFlags",
  DROP COLUMN IF EXISTS "contentReviewSettings";
