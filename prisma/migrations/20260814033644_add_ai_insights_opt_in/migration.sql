-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'WEEKLY_AI_SUMMARY';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "aiInsightsEnabled" BOOLEAN NOT NULL DEFAULT false;
