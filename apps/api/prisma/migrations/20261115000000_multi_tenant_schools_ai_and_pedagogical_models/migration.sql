-- Idempotent reconciliation migration generated via Prisma Migrate Diff

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "MaterialType" AS ENUM ('VIDEO', 'PDF', 'ARTICLE', 'TIP', 'EXTERNAL_LINK');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "AnnouncementAudience" AS ENUM ('ALL', 'TEACHERS_ONLY', 'CLASSROOM');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "AiPlanTier" AS ENUM ('ESSENTIAL', 'PRO');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "ChatRoomType" AS ENUM ('GLOBAL', 'CLASSROOM', 'DIRECT');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "AiExecutionStatus" AS ENUM ('SUCCESS', 'ERROR');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- the enum.
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'ADMIN';
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'SCHOOL';

-- DropForeignKey
ALTER TABLE "Lesson" DROP CONSTRAINT IF EXISTS "Lesson_subjectId_fkey";

-- AlterTable
DO $$ BEGIN
  ALTER TABLE "Classroom" ADD COLUMN IF NOT EXISTS "schoolId" TEXT;
EXCEPTION
  WHEN duplicate_column OR duplicate_object OR undefined_object OR undefined_column THEN NULL;
END $$;

-- AlterTable
DO $$ BEGIN
  ALTER TABLE "FlashcardReview" ALTER COLUMN "updatedAt" DROP DEFAULT;
EXCEPTION
  WHEN duplicate_column OR duplicate_object OR undefined_object OR undefined_column THEN NULL;
END $$;

-- AlterTable
DO $$ BEGIN
  ALTER TABLE "Lesson" ADD COLUMN IF NOT EXISTS "classroomId" TEXT,
ADD COLUMN IF NOT EXISTS "description" TEXT,
ADD COLUMN IF NOT EXISTS "fileUrl" TEXT,
ADD COLUMN IF NOT EXISTS "topicId" TEXT,
ADD COLUMN IF NOT EXISTS "type" "MaterialType" NOT NULL DEFAULT 'ARTICLE',
ADD COLUMN IF NOT EXISTS "youtubeUrl" TEXT,
ALTER COLUMN "subjectId" DROP NOT NULL;
EXCEPTION
  WHEN duplicate_column OR duplicate_object OR undefined_object OR undefined_column THEN NULL;
END $$;

-- AlterTable
DO $$ BEGIN
  ALTER TABLE "Note" ALTER COLUMN "updatedAt" DROP DEFAULT;
EXCEPTION
  WHEN duplicate_column OR duplicate_object OR undefined_object OR undefined_column THEN NULL;
END $$;

-- AlterTable
DO $$ BEGIN
  ALTER TABLE "Question" ADD COLUMN IF NOT EXISTS "authorId" TEXT,
ADD COLUMN IF NOT EXISTS "isCustom" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "lessonId" TEXT,
ADD COLUMN IF NOT EXISTS "schoolId" TEXT,
ADD COLUMN IF NOT EXISTS "subjectId" TEXT,
ADD COLUMN IF NOT EXISTS "topic" TEXT,
ADD COLUMN IF NOT EXISTS "topicId" TEXT;
EXCEPTION
  WHEN duplicate_column OR duplicate_object OR undefined_object OR undefined_column THEN NULL;
END $$;

-- AlterTable
DO $$ BEGIN
  ALTER TABLE "QuestionAttempt" ADD COLUMN IF NOT EXISTS "taskId" TEXT;
EXCEPTION
  WHEN duplicate_column OR duplicate_object OR undefined_object OR undefined_column THEN NULL;
END $$;

-- AlterTable
DO $$ BEGIN
  ALTER TABLE "Task" ADD COLUMN IF NOT EXISTS "creationMode" TEXT NOT NULL DEFAULT 'MANUAL_SELECTION',
ADD COLUMN IF NOT EXISTS "customQuestions" JSONB,
ADD COLUMN IF NOT EXISTS "difficulty" TEXT,
ADD COLUMN IF NOT EXISTS "subjectId" TEXT,
ADD COLUMN IF NOT EXISTS "topicId" TEXT,
ALTER COLUMN "total" SET DEFAULT 0,
ALTER COLUMN "status" SET DEFAULT 'APPROVED';
EXCEPTION
  WHEN duplicate_column OR duplicate_object OR undefined_object OR undefined_column THEN NULL;
END $$;

-- AlterTable
DO $$ BEGIN
  ALTER TABLE "Trail" ALTER COLUMN "updatedAt" DROP DEFAULT;
EXCEPTION
  WHEN duplicate_column OR duplicate_object OR undefined_object OR undefined_column THEN NULL;
END $$;

-- AlterTable
DO $$ BEGIN
  ALTER TABLE "TrailProgress" ALTER COLUMN "updatedAt" DROP DEFAULT;
EXCEPTION
  WHEN duplicate_column OR duplicate_object OR undefined_object OR undefined_column THEN NULL;
END $$;

-- AlterTable
DO $$ BEGIN
  ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "dailyStudyGoalMinutes" INTEGER NOT NULL DEFAULT 60,
ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN IF NOT EXISTS "schoolId" TEXT,
ADD COLUMN IF NOT EXISTS "targetCourse" TEXT,
ADD COLUMN IF NOT EXISTS "targetInstitution" TEXT,
ADD COLUMN IF NOT EXISTS "targetModality" TEXT DEFAULT 'AC',
ADD COLUMN IF NOT EXISTS "targetScore" INTEGER,
ADD COLUMN IF NOT EXISTS "triHistory" JSONB DEFAULT '[]',
ADD COLUMN IF NOT EXISTS "weeklyStudyGoalMinutes" INTEGER NOT NULL DEFAULT 360;
EXCEPTION
  WHEN duplicate_column OR duplicate_object OR undefined_object OR undefined_column THEN NULL;
END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "School" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "cnpj" TEXT,
    "code" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "settings" JSONB DEFAULT '{}',
    "aiPlanTier" "AiPlanTier" NOT NULL DEFAULT 'ESSENTIAL',
    "monthlyEssayPregradeLimit" INTEGER NOT NULL DEFAULT 300,
    "monthlyTutorCallsLimit" INTEGER NOT NULL DEFAULT 1500,
    "monthlyAnalystCallsLimit" INTEGER NOT NULL DEFAULT 100,
    "monthlyTokenBudget" INTEGER NOT NULL DEFAULT 2000000,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "School_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Announcement" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "targetAudience" "AnnouncementAudience" NOT NULL DEFAULT 'ALL',
    "classroomId" TEXT,
    "scheduledFor" TIMESTAMP(3),
    "notificationSentAt" TIMESTAMP(3),
    "authorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Announcement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "TaskSubmission" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "correctCount" INTEGER NOT NULL DEFAULT 0,
    "totalQuestions" INTEGER NOT NULL DEFAULT 0,
    "accuracyPercent" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "timeSpentMs" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'CORRIGIDO',
    "answers" JSONB,
    "xpEarned" INTEGER NOT NULL DEFAULT 0,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "EssaySubmission" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "competency1" INTEGER,
    "competency2" INTEGER,
    "competency3" INTEGER,
    "competency4" INTEGER,
    "competency5" INTEGER,
    "finalScore" INTEGER,
    "generalFeedback" TEXT,
    "annotations" JSONB DEFAULT '[]',
    "aiStatus" TEXT DEFAULT 'IDLE',
    "aiDraftFeedback" JSONB,
    "aiGradedAt" TIMESTAMP(3),
    "correctedById" TEXT,
    "correctedAt" TIMESTAMP(3),
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EssaySubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Topic" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "subjectId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Topic_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "SpacedRepetition" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "subjectId" TEXT,
    "interval" INTEGER NOT NULL DEFAULT 0,
    "repetitions" INTEGER NOT NULL DEFAULT 0,
    "easinessFactor" DOUBLE PRECISION NOT NULL DEFAULT 2.5,
    "nextReviewDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastReviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SpacedRepetition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ChatRoom" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "ChatRoomType" NOT NULL DEFAULT 'GLOBAL',
    "classroomId" TEXT,
    "directKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatRoom_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ChatMessage" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'GERAL',
    "subjectTag" TEXT,
    "likedByIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PushToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "platform" TEXT DEFAULT 'expo',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PushToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'SYSTEM',
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "route" TEXT,
    "routeParams" JSONB,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "StudyPlanItem" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dayOfWeek" INTEGER NOT NULL,
    "slotOrder" INTEGER NOT NULL DEFAULT 0,
    "subject" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "durationMinutes" INTEGER NOT NULL DEFAULT 30,
    "activityType" TEXT NOT NULL DEFAULT 'QUESTIONS',
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "completedAt" TIMESTAMP(3),
    "weekStart" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudyPlanItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "TaskTemplate" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "description" TEXT,
    "creationMode" TEXT NOT NULL DEFAULT 'CUSTOM',
    "questionIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "teacherId" TEXT NOT NULL,
    "schoolId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TaskTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "InstitutionalExam" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "durationMinutes" INTEGER NOT NULL DEFAULT 90,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "questionIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "classroomIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InstitutionalExam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "InstitutionalExamAttempt" (
    "id" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "classroomId" TEXT,
    "answers" JSONB NOT NULL DEFAULT '{}',
    "correctCount" INTEGER NOT NULL DEFAULT 0,
    "totalQuestions" INTEGER NOT NULL DEFAULT 0,
    "accuracyPercent" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "triScore" INTEGER NOT NULL DEFAULT 300,
    "areaScores" JSONB DEFAULT '{}',
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InstitutionalExamAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "QuestionFeedback" (
    "id" TEXT NOT NULL,
    "classroomId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "commentText" TEXT NOT NULL,
    "audioUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuestionFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AuditLog" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT,
    "details" JSONB DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "EssayRubricPreset" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "competency" INTEGER NOT NULL DEFAULT 1,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EssayRubricPreset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "SisuCutoffOverride" (
    "id" TEXT NOT NULL,
    "institution" TEXT NOT NULL,
    "courseSlug" TEXT NOT NULL,
    "modality" TEXT NOT NULL DEFAULT 'AC',
    "cutoffScore" INTEGER NOT NULL,
    "referenceEdition" TEXT NOT NULL DEFAULT 'SISU 2026',
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SisuCutoffOverride_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "FocusSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "subject" TEXT,
    "mode" TEXT NOT NULL DEFAULT 'FOCUS_25',
    "durationMinutes" INTEGER NOT NULL DEFAULT 25,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FocusSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AiExecutionLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "schoolId" TEXT,
    "role" TEXT NOT NULL DEFAULT 'STUDENT',
    "agentName" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "promptTokens" INTEGER NOT NULL DEFAULT 0,
    "completionTokens" INTEGER NOT NULL DEFAULT 0,
    "latencyMs" INTEGER NOT NULL DEFAULT 0,
    "toolsUsed" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "AiExecutionStatus" NOT NULL DEFAULT 'SUCCESS',
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiExecutionLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "_ChatRoomParticipants" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_ChatRoomParticipants_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "School_cnpj_key" ON "School"("cnpj");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "School_code_key" ON "School"("code");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "School_slug_key" ON "School"("slug");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "School_code_idx" ON "School"("code");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "School_slug_idx" ON "School"("slug");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "School_isActive_idx" ON "School"("isActive");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "School_createdAt_idx" ON "School"("createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Announcement_schoolId_idx" ON "Announcement"("schoolId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Announcement_targetAudience_idx" ON "Announcement"("targetAudience");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Announcement_classroomId_idx" ON "Announcement"("classroomId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Announcement_scheduledFor_idx" ON "Announcement"("scheduledFor");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Announcement_createdAt_idx" ON "Announcement"("createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "TaskSubmission_taskId_idx" ON "TaskSubmission"("taskId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "TaskSubmission_studentId_idx" ON "TaskSubmission"("studentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "TaskSubmission_status_idx" ON "TaskSubmission"("status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "TaskSubmission_submittedAt_idx" ON "TaskSubmission"("submittedAt");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "TaskSubmission_taskId_studentId_key" ON "TaskSubmission"("taskId", "studentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EssaySubmission_taskId_idx" ON "EssaySubmission"("taskId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EssaySubmission_studentId_idx" ON "EssaySubmission"("studentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EssaySubmission_status_idx" ON "EssaySubmission"("status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EssaySubmission_correctedById_idx" ON "EssaySubmission"("correctedById");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EssaySubmission_submittedAt_idx" ON "EssaySubmission"("submittedAt");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "EssaySubmission_taskId_studentId_key" ON "EssaySubmission"("taskId", "studentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Topic_subjectId_idx" ON "Topic"("subjectId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Topic_slug_idx" ON "Topic"("slug");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Topic_name_idx" ON "Topic"("name");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Topic_subjectId_slug_key" ON "Topic"("subjectId", "slug");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SpacedRepetition_userId_nextReviewDate_idx" ON "SpacedRepetition"("userId", "nextReviewDate");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SpacedRepetition_questionId_idx" ON "SpacedRepetition"("questionId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SpacedRepetition_subjectId_idx" ON "SpacedRepetition"("subjectId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SpacedRepetition_nextReviewDate_idx" ON "SpacedRepetition"("nextReviewDate");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "SpacedRepetition_userId_questionId_key" ON "SpacedRepetition"("userId", "questionId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ChatRoom_classroomId_key" ON "ChatRoom"("classroomId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ChatRoom_directKey_key" ON "ChatRoom"("directKey");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ChatRoom_type_idx" ON "ChatRoom"("type");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ChatRoom_classroomId_idx" ON "ChatRoom"("classroomId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ChatRoom_updatedAt_idx" ON "ChatRoom"("updatedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ChatMessage_roomId_createdAt_idx" ON "ChatMessage"("roomId", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ChatMessage_senderId_idx" ON "ChatMessage"("senderId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "PushToken_token_key" ON "PushToken"("token");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PushToken_userId_idx" ON "PushToken"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Notification_userId_isRead_idx" ON "Notification"("userId", "isRead");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "StudyPlanItem_userId_weekStart_idx" ON "StudyPlanItem"("userId", "weekStart");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "StudyPlanItem_userId_dayOfWeek_idx" ON "StudyPlanItem"("userId", "dayOfWeek");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "TaskTemplate_teacherId_idx" ON "TaskTemplate"("teacherId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "TaskTemplate_schoolId_idx" ON "TaskTemplate"("schoolId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "InstitutionalExam_schoolId_idx" ON "InstitutionalExam"("schoolId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "InstitutionalExam_startsAt_endsAt_idx" ON "InstitutionalExam"("startsAt", "endsAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "InstitutionalExamAttempt_examId_idx" ON "InstitutionalExamAttempt"("examId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "InstitutionalExamAttempt_studentId_idx" ON "InstitutionalExamAttempt"("studentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "InstitutionalExamAttempt_classroomId_idx" ON "InstitutionalExamAttempt"("classroomId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "InstitutionalExamAttempt_examId_studentId_key" ON "InstitutionalExamAttempt"("examId", "studentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "QuestionFeedback_classroomId_idx" ON "QuestionFeedback"("classroomId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "QuestionFeedback_questionId_idx" ON "QuestionFeedback"("questionId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "QuestionFeedback_teacherId_idx" ON "QuestionFeedback"("teacherId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "QuestionFeedback_createdAt_idx" ON "QuestionFeedback"("createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AuditLog_schoolId_idx" ON "AuditLog"("schoolId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AuditLog_actorId_idx" ON "AuditLog"("actorId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AuditLog_action_idx" ON "AuditLog"("action");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EssayRubricPreset_teacherId_idx" ON "EssayRubricPreset"("teacherId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EssayRubricPreset_competency_idx" ON "EssayRubricPreset"("competency");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SisuCutoffOverride_institution_idx" ON "SisuCutoffOverride"("institution");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SisuCutoffOverride_courseSlug_idx" ON "SisuCutoffOverride"("courseSlug");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "SisuCutoffOverride_institution_courseSlug_modality_key" ON "SisuCutoffOverride"("institution", "courseSlug", "modality");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "FocusSession_userId_idx" ON "FocusSession"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "FocusSession_userId_createdAt_idx" ON "FocusSession"("userId", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AiExecutionLog_schoolId_idx" ON "AiExecutionLog"("schoolId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AiExecutionLog_agentName_idx" ON "AiExecutionLog"("agentName");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AiExecutionLog_createdAt_idx" ON "AiExecutionLog"("createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AiExecutionLog_userId_idx" ON "AiExecutionLog"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "_ChatRoomParticipants_B_index" ON "_ChatRoomParticipants"("B");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Classroom_schoolId_idx" ON "Classroom"("schoolId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Lesson_topicId_idx" ON "Lesson"("topicId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Lesson_classroomId_idx" ON "Lesson"("classroomId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Lesson_type_idx" ON "Lesson"("type");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Question_subjectId_idx" ON "Question"("subjectId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Question_topicId_idx" ON "Question"("topicId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Question_lessonId_idx" ON "Question"("lessonId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "QuestionAttempt_taskId_idx" ON "QuestionAttempt"("taskId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Subject_slug_idx" ON "Subject"("slug");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Task_subjectId_idx" ON "Task"("subjectId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Task_topicId_idx" ON "Task"("topicId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "User_schoolId_idx" ON "User"("schoolId");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "User" ADD CONSTRAINT "User_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Announcement" ADD CONSTRAINT "Announcement_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Announcement" ADD CONSTRAINT "Announcement_classroomId_fkey" FOREIGN KEY ("classroomId") REFERENCES "Classroom"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Announcement" ADD CONSTRAINT "Announcement_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Classroom" ADD CONSTRAINT "Classroom_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Task" ADD CONSTRAINT "Task_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Task" ADD CONSTRAINT "Task_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "Topic"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Task" ADD CONSTRAINT "Task_classroomId_fkey" FOREIGN KEY ("classroomId") REFERENCES "Classroom"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "TaskSubmission" ADD CONSTRAINT "TaskSubmission_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "TaskSubmission" ADD CONSTRAINT "TaskSubmission_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "EssaySubmission" ADD CONSTRAINT "EssaySubmission_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "EssaySubmission" ADD CONSTRAINT "EssaySubmission_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "EssaySubmission" ADD CONSTRAINT "EssaySubmission_correctedById_fkey" FOREIGN KEY ("correctedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Note" ADD CONSTRAINT "Note_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Note" ADD CONSTRAINT "Note_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Trail" ADD CONSTRAINT "Trail_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "TrailProgress" ADD CONSTRAINT "TrailProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "TrailProgress" ADD CONSTRAINT "TrailProgress_trailId_fkey" FOREIGN KEY ("trailId") REFERENCES "Trail"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Question" ADD CONSTRAINT "Question_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Question" ADD CONSTRAINT "Question_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "Topic"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Question" ADD CONSTRAINT "Question_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Question" ADD CONSTRAINT "Question_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "QuestionAttempt" ADD CONSTRAINT "QuestionAttempt_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "QuestionAttempt" ADD CONSTRAINT "QuestionAttempt_offlineSyncLogId_fkey" FOREIGN KEY ("offlineSyncLogId") REFERENCES "OfflineSyncLog"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "QuestionAttempt" ADD CONSTRAINT "QuestionAttempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "QuestionAttempt" ADD CONSTRAINT "QuestionAttempt_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "OfflineSyncLog" ADD CONSTRAINT "OfflineSyncLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Topic" ADD CONSTRAINT "Topic_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "Topic"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_classroomId_fkey" FOREIGN KEY ("classroomId") REFERENCES "Classroom"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "FlashcardReview" ADD CONSTRAINT "FlashcardReview_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "FlashcardReview" ADD CONSTRAINT "FlashcardReview_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "SpacedRepetition" ADD CONSTRAINT "SpacedRepetition_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "SpacedRepetition" ADD CONSTRAINT "SpacedRepetition_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "SpacedRepetition" ADD CONSTRAINT "SpacedRepetition_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "StreakLog" ADD CONSTRAINT "StreakLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "DuelMatch" ADD CONSTRAINT "DuelMatch_winnerId_fkey" FOREIGN KEY ("winnerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "DuelPlayer" ADD CONSTRAINT "DuelPlayer_duelMatchId_fkey" FOREIGN KEY ("duelMatchId") REFERENCES "DuelMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "DuelPlayer" ADD CONSTRAINT "DuelPlayer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ChatRoom" ADD CONSTRAINT "ChatRoom_classroomId_fkey" FOREIGN KEY ("classroomId") REFERENCES "Classroom"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "ChatRoom"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "PushToken" ADD CONSTRAINT "PushToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "StudyPlanItem" ADD CONSTRAINT "StudyPlanItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "TaskTemplate" ADD CONSTRAINT "TaskTemplate_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "InstitutionalExam" ADD CONSTRAINT "InstitutionalExam_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "InstitutionalExam" ADD CONSTRAINT "InstitutionalExam_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "InstitutionalExamAttempt" ADD CONSTRAINT "InstitutionalExamAttempt_examId_fkey" FOREIGN KEY ("examId") REFERENCES "InstitutionalExam"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "InstitutionalExamAttempt" ADD CONSTRAINT "InstitutionalExamAttempt_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "QuestionFeedback" ADD CONSTRAINT "QuestionFeedback_classroomId_fkey" FOREIGN KEY ("classroomId") REFERENCES "Classroom"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "QuestionFeedback" ADD CONSTRAINT "QuestionFeedback_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "QuestionFeedback" ADD CONSTRAINT "QuestionFeedback_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "EssayRubricPreset" ADD CONSTRAINT "EssayRubricPreset_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "FocusSession" ADD CONSTRAINT "FocusSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "_ChatRoomParticipants" ADD CONSTRAINT "_ChatRoomParticipants_A_fkey" FOREIGN KEY ("A") REFERENCES "ChatRoom"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "_ChatRoomParticipants" ADD CONSTRAINT "_ChatRoomParticipants_B_fkey" FOREIGN KEY ("B") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
