-- CreateEnum
CREATE TYPE "SubscriptionPlan" AS ENUM ('FREE', 'ORGANIZER');

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('ACTIVE', 'EXPIRED', 'CANCELED');

-- AlterTable
ALTER TABLE "Competition" ADD COLUMN     "organizerTeamId" TEXT,
ADD COLUMN     "sponsorLogoUrl" TEXT,
ADD COLUMN     "sponsorName" TEXT,
ADD COLUMN     "sponsorUrl" TEXT;

-- AlterTable
ALTER TABLE "Team" ADD COLUMN     "brandColor" TEXT,
ADD COLUMN     "brandName" TEXT;

-- CreateTable
CREATE TABLE "Subscription" (
    "id" TEXT NOT NULL,
    "plan" "SubscriptionPlan" NOT NULL DEFAULT 'FREE',
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
    "periodEnd" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "teamId" TEXT NOT NULL,

    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_teamId_key" ON "Subscription"("teamId");

-- CreateIndex
CREATE INDEX "Competition_organizerTeamId_createdAt_idx" ON "Competition"("organizerTeamId", "createdAt");

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Competition" ADD CONSTRAINT "Competition_organizerTeamId_fkey" FOREIGN KEY ("organizerTeamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;
