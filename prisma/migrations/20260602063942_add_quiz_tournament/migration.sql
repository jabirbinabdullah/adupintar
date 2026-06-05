-- AlterEnum
ALTER TYPE "CompetitionType" ADD VALUE 'QUIZ';

-- AlterTable
ALTER TABLE "Competition" ADD COLUMN     "quizId" TEXT,
ADD COLUMN     "timePerQuestion" INTEGER NOT NULL DEFAULT 30;

-- AlterTable
ALTER TABLE "Match" ADD COLUMN     "quizRoomId" TEXT;
