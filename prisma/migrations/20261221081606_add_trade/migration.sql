-- CreateTable
CREATE TABLE "Trade" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "mockId" TEXT NOT NULL,
    "atOverall" INTEGER NOT NULL,
    "userTeamId" TEXT NOT NULL,
    "cpuTeamId" TEXT NOT NULL,
    "userSends" INTEGER[],
    "cpuSends" INTEGER[],
    "cpuReceives" DOUBLE PRECISION NOT NULL,
    "cpuGives" DOUBLE PRECISION NOT NULL,
    "accepted" BOOLEAN NOT NULL,

    CONSTRAINT "Trade_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "Trade" ADD CONSTRAINT "Trade_mockId_fkey" FOREIGN KEY ("mockId") REFERENCES "Mock"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Trade" ADD CONSTRAINT "Trade_userTeamId_fkey" FOREIGN KEY ("userTeamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Trade" ADD CONSTRAINT "Trade_cpuTeamId_fkey" FOREIGN KEY ("cpuTeamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
