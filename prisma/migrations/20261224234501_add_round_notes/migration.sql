-- CreateTable
CREATE TABLE "RoundNote" (
    "mockId" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RoundNote_pkey" PRIMARY KEY ("mockId","round")
);

-- AddForeignKey
ALTER TABLE "RoundNote" ADD CONSTRAINT "RoundNote_mockId_fkey" FOREIGN KEY ("mockId") REFERENCES "Mock"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
