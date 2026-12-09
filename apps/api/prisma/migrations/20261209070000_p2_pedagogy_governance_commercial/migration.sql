-- P2: Intervenção pedagógica, governança de questões, vínculo de responsável e operação comercial por escola

ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'GUARDIAN';
ALTER TYPE "QuestionReviewStatus" ADD VALUE IF NOT EXISTS 'DRAFT';
ALTER TYPE "QuestionReviewStatus" ADD VALUE IF NOT EXISTS 'RETIRED';

DO $$ BEGIN
  CREATE TYPE "InterventionStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'CONTACTED', 'RESOLVED', 'DISMISSED');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "School"
  ADD COLUMN IF NOT EXISTS "maxStudents" INTEGER NOT NULL DEFAULT 200,
  ADD COLUMN IF NOT EXISTS "maxTeachers" INTEGER NOT NULL DEFAULT 25,
  ADD COLUMN IF NOT EXISTS "featureFlags" JSONB DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS "contentReviewSettings" JSONB DEFAULT '{}';

ALTER TABLE "Question"
  ADD COLUMN IF NOT EXISTS "isAiGenerated" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "QuestionRevisionLog" (
  "id" TEXT NOT NULL,
  "questionId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "previousStatus" "QuestionReviewStatus",
  "newStatus" "QuestionReviewStatus" NOT NULL,
  "changeSummary" TEXT NOT NULL,
  "snapshot" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "QuestionRevisionLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "QuestionRevisionLog_questionId_createdAt_idx" ON "QuestionRevisionLog"("questionId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "QuestionRevisionLog"
    ADD CONSTRAINT "QuestionRevisionLog_questionId_fkey"
    FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "InterventionCase" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "classroomId" TEXT,
  "studentId" TEXT NOT NULL,
  "assignedToId" TEXT,
  "createdById" TEXT,
  "signalType" TEXT NOT NULL,
  "signalSummary" TEXT NOT NULL,
  "signalSource" TEXT NOT NULL DEFAULT 'AUTOMATIC_SIGNAL',
  "educatorDecision" TEXT,
  "suggestedAction" TEXT,
  "dueDate" TIMESTAMP(3),
  "status" "InterventionStatus" NOT NULL DEFAULT 'OPEN',
  "outcomeSummary" TEXT,
  "resolvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InterventionCase_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "InterventionCase_schoolId_status_idx" ON "InterventionCase"("schoolId", "status");
CREATE INDEX IF NOT EXISTS "InterventionCase_classroomId_status_idx" ON "InterventionCase"("classroomId", "status");
CREATE INDEX IF NOT EXISTS "InterventionCase_studentId_idx" ON "InterventionCase"("studentId");
CREATE INDEX IF NOT EXISTS "InterventionCase_assignedToId_idx" ON "InterventionCase"("assignedToId");

CREATE TABLE IF NOT EXISTS "InterventionNote" (
  "id" TEXT NOT NULL,
  "caseId" TEXT NOT NULL,
  "authorId" TEXT NOT NULL,
  "entryType" TEXT NOT NULL DEFAULT 'CONTACT',
  "content" TEXT NOT NULL,
  "recommendedTaskId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InterventionNote_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "InterventionNote_caseId_createdAt_idx" ON "InterventionNote"("caseId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "InterventionNote"
    ADD CONSTRAINT "InterventionNote_caseId_fkey"
    FOREIGN KEY ("caseId") REFERENCES "InterventionCase"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "GuardianLink" (
  "id" TEXT NOT NULL,
  "guardianId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "schoolId" TEXT,
  "relationship" TEXT NOT NULL DEFAULT 'RESPONSAVEL',
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "allowEssays" BOOLEAN NOT NULL DEFAULT false,
  "allowMessages" BOOLEAN NOT NULL DEFAULT false,
  "grantedById" TEXT,
  "revokedById" TEXT,
  "revokedAt" TIMESTAMP(3),
  "revocationReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GuardianLink_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "GuardianLink_guardianId_studentId_key" ON "GuardianLink"("guardianId", "studentId");
CREATE INDEX IF NOT EXISTS "GuardianLink_guardianId_status_idx" ON "GuardianLink"("guardianId", "status");
CREATE INDEX IF NOT EXISTS "GuardianLink_studentId_status_idx" ON "GuardianLink"("studentId", "status");
CREATE INDEX IF NOT EXISTS "GuardianLink_schoolId_idx" ON "GuardianLink"("schoolId");

CREATE TABLE IF NOT EXISTS "SupportAccessGrant" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "supportUserId" TEXT NOT NULL,
  "grantedById" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "scope" TEXT NOT NULL DEFAULT 'READ_ONLY_DIAGNOSTIC',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SupportAccessGrant_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "SupportAccessGrant_schoolId_supportUserId_idx" ON "SupportAccessGrant"("schoolId", "supportUserId");
CREATE INDEX IF NOT EXISTS "SupportAccessGrant_expiresAt_idx" ON "SupportAccessGrant"("expiresAt");
