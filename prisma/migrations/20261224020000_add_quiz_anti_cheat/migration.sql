-- AlterTable
ALTER TABLE "AntiCheatEvent" ALTER COLUMN "attemptId" DROP NOT NULL;
ALTER TABLE "AntiCheatEvent" ADD COLUMN "competitionId" TEXT;
ALTER TABLE "AntiCheatEvent" ADD COLUMN "matchId" TEXT;
ALTER TABLE "AntiCheatEvent" ADD COLUMN "userId" TEXT;

-- CreateIndex
CREATE INDEX "AntiCheatEvent_competitionId_idx" ON "AntiCheatEvent"("competitionId");

-- CreateIndex
CREATE INDEX "AntiCheatEvent_matchId_idx" ON "AntiCheatEvent"("matchId");

-- AddForeignKey
ALTER TABLE "AntiCheatEvent" ADD CONSTRAINT "AntiCheatEvent_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AntiCheatEvent" ADD CONSTRAINT "AntiCheatEvent_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AntiCheatEvent" ADD CONSTRAINT "AntiCheatEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
