-- CreateEnum
CREATE TYPE "PriorityTier" AS ENUM ('MAXIMA', 'ALTA', 'MEDIA', 'COMPLEMENTAR');

-- CreateEnum
CREATE TYPE "QuestionApplicationType" AS ENUM ('REGULAR', 'PPL_REAPLICACAO', 'ESPECIAL', 'INEDITO');

-- CreateEnum
CREATE TYPE "ErrorRootCause" AS ENUM ('THEORY_GAP', 'INTERPRETATION', 'DISTRACTOR', 'UNIT_CALC', 'TIME_FATIGUE');

-- AlterTable
ALTER TABLE "Question" ADD COLUMN     "applicationType" "QuestionApplicationType" NOT NULL DEFAULT 'REGULAR',
ADD COLUMN     "hasRealStatement" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "isAnnulled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "nationalAccuracyPct" DOUBLE PRECISION,
ADD COLUMN     "questionNumber" TEXT,
ADD COLUMN     "sourceReference" TEXT,
ADD COLUMN     "testletGroupId" TEXT;

-- AlterTable
ALTER TABLE "QuestionAttempt" ADD COLUMN     "errorRootCause" "ErrorRootCause";

-- AlterTable
ALTER TABLE "SpacedRepetition" ADD COLUMN     "errorRootCause" "ErrorRootCause";

-- AlterTable
ALTER TABLE "Topic" ADD COLUMN     "ipeScore" DOUBLE PRECISION,
ADD COLUMN     "isEmerging" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "prerequisites" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "priorityTier" "PriorityTier",
ADD COLUMN     "studyCycle" INTEGER;

-- CreateIndex
CREATE INDEX "Question_applicationType_idx" ON "Question"("applicationType");

-- CreateIndex
CREATE INDEX "Question_isAnnulled_idx" ON "Question"("isAnnulled");

-- CreateIndex
CREATE INDEX "Question_testletGroupId_idx" ON "Question"("testletGroupId");

-- CreateIndex
CREATE INDEX "QuestionAttempt_userId_errorRootCause_idx" ON "QuestionAttempt"("userId", "errorRootCause");

-- CreateIndex
CREATE INDEX "Topic_priorityTier_idx" ON "Topic"("priorityTier");

-- CreateIndex
CREATE INDEX "Topic_ipeScore_idx" ON "Topic"("ipeScore");
