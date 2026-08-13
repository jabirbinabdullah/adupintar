-- CreateIndex
CREATE UNIQUE INDEX "QuizAttempt_userId_quizId_duelId_key" ON "QuizAttempt"("userId", "quizId", "duelId");
