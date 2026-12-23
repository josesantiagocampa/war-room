-- AlterTable
ALTER TABLE "OffBoardPick" ADD COLUMN     "originalTeamId" TEXT;

-- CreateTable
CREATE TABLE "FutureSlot" (
    "overall" INTEGER NOT NULL,
    "round" INTEGER NOT NULL,
    "originalTeamId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "asOf" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FutureSlot_pkey" PRIMARY KEY ("overall")
);

-- AddForeignKey
ALTER TABLE "FutureSlot" ADD CONSTRAINT "FutureSlot_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
