-- CreateEnum
CREATE TYPE "LeagueTier" AS ENUM ('BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'DIAMOND');

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'LEAGUE_RESULT';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "XpSource" ADD VALUE 'STREAK_WAGER_PLACED';
ALTER TYPE "XpSource" ADD VALUE 'STREAK_WAGER_WON';

-- AlterTable
ALTER TABLE "Streak" ADD COLUMN     "wagerDate" TEXT,
ADD COLUMN     "wagerXp" INTEGER;

-- CreateTable
CREATE TABLE "WeeklyLeague" (
    "id" TEXT NOT NULL,
    "weekStart" TEXT NOT NULL,
    "tier" "LeagueTier" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WeeklyLeague_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeeklyLeagueEntry" (
    "id" TEXT NOT NULL,
    "xpGained" INTEGER NOT NULL DEFAULT 0,
    "rank" INTEGER,
    "leagueId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "WeeklyLeagueEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Achievement" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "icon" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Achievement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserAchievement" (
    "id" TEXT NOT NULL,
    "unlockedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    "achievementId" TEXT NOT NULL,

    CONSTRAINT "UserAchievement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WeeklyLeague_weekStart_idx" ON "WeeklyLeague"("weekStart");

-- CreateIndex
CREATE UNIQUE INDEX "WeeklyLeague_weekStart_tier_key" ON "WeeklyLeague"("weekStart", "tier");

-- CreateIndex
CREATE INDEX "WeeklyLeagueEntry_userId_idx" ON "WeeklyLeagueEntry"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "WeeklyLeagueEntry_leagueId_userId_key" ON "WeeklyLeagueEntry"("leagueId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "Achievement_key_key" ON "Achievement"("key");

-- CreateIndex
CREATE INDEX "UserAchievement_userId_idx" ON "UserAchievement"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "UserAchievement_userId_achievementId_key" ON "UserAchievement"("userId", "achievementId");

-- AddForeignKey
ALTER TABLE "WeeklyLeagueEntry" ADD CONSTRAINT "WeeklyLeagueEntry_leagueId_fkey" FOREIGN KEY ("leagueId") REFERENCES "WeeklyLeague"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeeklyLeagueEntry" ADD CONSTRAINT "WeeklyLeagueEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserAchievement" ADD CONSTRAINT "UserAchievement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserAchievement" ADD CONSTRAINT "UserAchievement_achievementId_fkey" FOREIGN KEY ("achievementId") REFERENCES "Achievement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
