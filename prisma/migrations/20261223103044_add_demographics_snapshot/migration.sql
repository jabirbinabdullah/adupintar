-- CreateTable
CREATE TABLE "DemographicsSnapshot" (
    "competitionId" TEXT NOT NULL,
    "tables" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DemographicsSnapshot_pkey" PRIMARY KEY ("competitionId")
);

-- AddForeignKey
ALTER TABLE "DemographicsSnapshot" ADD CONSTRAINT "DemographicsSnapshot_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition"("id") ON DELETE CASCADE ON UPDATE CASCADE;
