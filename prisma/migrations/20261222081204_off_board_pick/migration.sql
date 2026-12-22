-- CreateTable
CREATE TABLE "OffBoardPick" (
    "overall" INTEGER NOT NULL,
    "mockId" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "teamId" TEXT NOT NULL,

    CONSTRAINT "OffBoardPick_pkey" PRIMARY KEY ("mockId","overall")
);

-- AddForeignKey
ALTER TABLE "OffBoardPick" ADD CONSTRAINT "OffBoardPick_mockId_fkey" FOREIGN KEY ("mockId") REFERENCES "Mock"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OffBoardPick" ADD CONSTRAINT "OffBoardPick_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
