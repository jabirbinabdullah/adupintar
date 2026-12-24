-- CreateEnum
CREATE TYPE "MatchBracket" AS ENUM ('WINNERS', 'LOSERS', 'GRAND_FINAL');

-- AlterEnum
ALTER TYPE "CompetitionFormat" ADD VALUE 'DOUBLE_ELIMINATION';

-- DropIndex
DROP INDEX "Match_participant1Id_participant2Id_competitionId_round_key";

-- AlterTable
ALTER TABLE "Match" ADD COLUMN     "bracket" "MatchBracket" NOT NULL DEFAULT 'WINNERS';

-- CreateIndex
CREATE UNIQUE INDEX "Match_participant1Id_participant2Id_competitionId_round_bra_key" ON "Match"("participant1Id", "participant2Id", "competitionId", "round", "bracket");

