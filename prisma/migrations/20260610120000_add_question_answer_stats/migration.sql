-- AlterTable: tambah counter performa ke Question
ALTER TABLE "Question" ADD COLUMN "timesAnswered" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Question" ADD COLUMN "timesCorrect" INTEGER NOT NULL DEFAULT 0;

-- CreateTable: log jawaban per soal per pemain
CREATE TABLE "QuestionAnswer" (
    "id" TEXT NOT NULL,
    "isCorrect" BOOLEAN NOT NULL,
    "timeSpent" INTEGER,
    "answeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "questionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "competitionId" TEXT,

    CONSTRAINT "QuestionAnswer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "QuestionAnswer_questionId_idx" ON "QuestionAnswer"("questionId");
CREATE INDEX "QuestionAnswer_userId_idx" ON "QuestionAnswer"("userId");
CREATE INDEX "QuestionAnswer_competitionId_idx" ON "QuestionAnswer"("competitionId");
CREATE INDEX "QuestionAnswer_answeredAt_idx" ON "QuestionAnswer"("answeredAt");

-- AddForeignKey
ALTER TABLE "QuestionAnswer" ADD CONSTRAINT "QuestionAnswer_questionId_fkey"
    FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "QuestionAnswer" ADD CONSTRAINT "QuestionAnswer_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "QuestionAnswer" ADD CONSTRAINT "QuestionAnswer_competitionId_fkey"
    FOREIGN KEY ("competitionId") REFERENCES "Competition"("id") ON DELETE SET NULL ON UPDATE CASCADE;
