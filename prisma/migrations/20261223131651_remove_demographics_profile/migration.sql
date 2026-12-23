/*
  Warnings:

  - You are about to drop the `DemographicsSnapshot` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `UserDemographics` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "DemographicsSnapshot" DROP CONSTRAINT "DemographicsSnapshot_competitionId_fkey";

-- DropForeignKey
ALTER TABLE "UserDemographics" DROP CONSTRAINT "UserDemographics_userId_fkey";

-- DropTable
DROP TABLE "DemographicsSnapshot";

-- DropTable
DROP TABLE "UserDemographics";

-- DropEnum
DROP TYPE "Gender";
