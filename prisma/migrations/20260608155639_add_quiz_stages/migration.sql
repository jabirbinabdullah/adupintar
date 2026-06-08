/*
  Warnings:

  - You are about to drop the `QuizQuestion` table. If the table is not empty, all the data it contains will be lost.

*/
-- CreateEnum
CREATE TYPE "StageType" AS ENUM ('WAJIB', 'REBUTAN', 'LEMPARAN', 'CHALLENGE');

-- AlterEnum
ALTER TYPE "QuestionType" ADD VALUE 'SHORT_ANSWER';

-- DropForeignKey
ALTER TABLE "QuizQuestion" DROP CONSTRAINT "QuizQuestion_questionId_fkey";

-- DropForeignKey
ALTER TABLE "QuizQuestion" DROP CONSTRAINT "QuizQuestion_quizId_fkey";

-- DropTable
DROP TABLE "QuizQuestion";

-- CreateTable
CREATE TABLE "QuizStage" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "StageType" NOT NULL DEFAULT 'WAJIB',
    "order" INTEGER NOT NULL,
    "description" TEXT,
    "timePerQuestion" INTEGER NOT NULL DEFAULT 30,
    "pointsCorrect" INTEGER NOT NULL DEFAULT 10,
    "pointsWrong" INTEGER NOT NULL DEFAULT 0,
    "pointsPass" INTEGER NOT NULL DEFAULT 5,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "quizId" TEXT NOT NULL,

    CONSTRAINT "QuizStage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StageQuestion" (
    "id" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "stageId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,

    CONSTRAINT "StageQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "QuizStage_quizId_order_idx" ON "QuizStage"("quizId", "order");

-- CreateIndex
CREATE INDEX "StageQuestion_stageId_order_idx" ON "StageQuestion"("stageId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "StageQuestion_stageId_questionId_key" ON "StageQuestion"("stageId", "questionId");

-- AddForeignKey
ALTER TABLE "QuizStage" ADD CONSTRAINT "QuizStage_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StageQuestion" ADD CONSTRAINT "StageQuestion_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "QuizStage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StageQuestion" ADD CONSTRAINT "StageQuestion_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
