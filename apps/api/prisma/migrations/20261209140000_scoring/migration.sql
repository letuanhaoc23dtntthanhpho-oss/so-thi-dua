-- CreateEnum
CREATE TYPE "EvaluationSource" AS ENUM ('AI', 'MANUAL', 'SKIP', 'REMINDER');

-- CreateEnum
CREATE TYPE "AiUsageKind" AS ENUM ('SCORING', 'QUIZ');

-- CreateTable
CREATE TABLE "ScoringBatch" (
    "id" UUID NOT NULL,
    "scorerId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScoringBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Evaluation" (
    "id" UUID NOT NULL,
    "batchId" UUID NOT NULL,
    "tab" "ScoringTab" NOT NULL,
    "source" "EvaluationSource" NOT NULL,
    "criterionId" UUID,
    "criterionName" TEXT NOT NULL,
    "maxScore" DECIMAL(4,1) NOT NULL,
    "classId" UUID,
    "roomId" UUID,
    "areaId" UUID,
    "score" DECIMAL(4,1) NOT NULL,
    "note" TEXT,
    "photoKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "scorerId" UUID,
    "scorerName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Evaluation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiUsage" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kind" "AiUsageKind" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiUsage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Evaluation_createdAt_idx" ON "Evaluation"("createdAt");

-- CreateIndex
CREATE INDEX "Evaluation_classId_createdAt_idx" ON "Evaluation"("classId", "createdAt");

-- CreateIndex
CREATE INDEX "Evaluation_roomId_createdAt_idx" ON "Evaluation"("roomId", "createdAt");

-- CreateIndex
CREATE INDEX "Evaluation_areaId_createdAt_idx" ON "Evaluation"("areaId", "createdAt");

-- CreateIndex
CREATE INDEX "Evaluation_scorerId_createdAt_idx" ON "Evaluation"("scorerId", "createdAt");

-- CreateIndex
CREATE INDEX "Evaluation_batchId_idx" ON "Evaluation"("batchId");

-- CreateIndex
CREATE INDEX "AiUsage_userId_kind_createdAt_idx" ON "AiUsage"("userId", "kind", "createdAt");

-- AddForeignKey
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ScoringBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_criterionId_fkey" FOREIGN KEY ("criterionId") REFERENCES "Criterion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_areaId_fkey" FOREIGN KEY ("areaId") REFERENCES "Area"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_scorerId_fkey" FOREIGN KEY ("scorerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiUsage" ADD CONSTRAINT "AiUsage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Ràng buộc viết tay (spec §3.1)
ALTER TABLE "Evaluation" ADD CONSTRAINT evaluation_target CHECK (
  ("tab"='DORM'  AND "roomId"  IS NOT NULL AND "areaId" IS NULL AND "classId" IS NULL) OR
  ("tab"='AREA'  AND "areaId"  IS NOT NULL AND "roomId" IS NULL AND "classId" IS NULL) OR
  ("tab"='CLASS' AND "classId" IS NOT NULL AND "roomId" IS NULL AND "areaId"  IS NULL));
ALTER TABLE "Evaluation" ADD CONSTRAINT evaluation_score CHECK ("score" >= 0 AND "score" <= "maxScore");