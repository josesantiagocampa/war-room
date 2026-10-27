-- CreateEnum
CREATE TYPE "Position" AS ENUM ('QB', 'RB', 'WR', 'TE', 'OT', 'IOL', 'DL', 'EDGE', 'LB', 'CB', 'S');

-- CreateEnum
CREATE TYPE "Persona" AS ENUM ('BEST_AVAILABLE', 'NEEDS_DRIVEN', 'TRADE_HAPPY');

-- CreateTable
CREATE TABLE "Prospect" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" "Position" NOT NULL,
    "school" TEXT NOT NULL,
    "boardRank" INTEGER NOT NULL,
    "heightIn" INTEGER NOT NULL,
    "weightLb" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL,

    CONSTRAINT "Prospect_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Team" (
    "id" TEXT NOT NULL,
    "persona" "Persona" NOT NULL,
    "needs" "Position"[],

    CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DraftSlot" (
    "overall" INTEGER NOT NULL,
    "round" INTEGER NOT NULL,
    "teamId" TEXT NOT NULL,
    "asOf" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DraftSlot_pkey" PRIMARY KEY ("overall")
);

-- CreateTable
CREATE TABLE "Mock" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rounds" INTEGER NOT NULL,
    "temp" INTEGER NOT NULL,
    "seed" INTEGER NOT NULL,
    "currentPick" INTEGER NOT NULL DEFAULT 1,
    "orderAsOf" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Mock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MockPick" (
    "overall" INTEGER NOT NULL,
    "mockId" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "teamId" TEXT NOT NULL,
    "prospectId" TEXT,

    CONSTRAINT "MockPick_pkey" PRIMARY KEY ("mockId","overall")
);

-- AddForeignKey
ALTER TABLE "DraftSlot" ADD CONSTRAINT "DraftSlot_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MockPick" ADD CONSTRAINT "MockPick_mockId_fkey" FOREIGN KEY ("mockId") REFERENCES "Mock"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MockPick" ADD CONSTRAINT "MockPick_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MockPick" ADD CONSTRAINT "MockPick_prospectId_fkey" FOREIGN KEY ("prospectId") REFERENCES "Prospect"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
