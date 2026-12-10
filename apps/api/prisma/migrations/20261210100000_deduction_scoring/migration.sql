-- Pha 13 (D-92..D-98, D-97): nội dung chấm tự cấu hình, chấm trừ điểm, bỏ AI.
-- Chưa triển khai thật ⇒ xóa dữ liệu chấm cũ trước khi đổi mô hình.
TRUNCATE "Appeal", "Evaluation", "ScoringBatch", "Criterion" CASCADE;
ALTER TABLE "Evaluation" DROP CONSTRAINT IF EXISTS evaluation_target;
ALTER TABLE "Criterion" DROP CONSTRAINT IF EXISTS criterion_max;
ALTER TABLE "Appeal" DROP CONSTRAINT IF EXISTS appeal_resolution;

-- CreateEnum
CREATE TYPE "TargetKind" AS ENUM ('CLASS', 'CUSTOM');

-- AlterEnum
BEGIN;
CREATE TYPE "EvaluationSource_new" AS ENUM ('MANUAL', 'SKIP', 'REMINDER');
ALTER TABLE "Evaluation" ALTER COLUMN "source" TYPE "EvaluationSource_new" USING ("source"::text::"EvaluationSource_new");
ALTER TYPE "EvaluationSource" RENAME TO "EvaluationSource_old";
ALTER TYPE "EvaluationSource_new" RENAME TO "EvaluationSource";
DROP TYPE "public"."EvaluationSource_old";
COMMIT;

-- DropForeignKey
ALTER TABLE "AiUsage" DROP CONSTRAINT "AiUsage_userId_fkey";

-- DropForeignKey
ALTER TABLE "Area" DROP CONSTRAINT "Area_classId_fkey";

-- DropForeignKey
ALTER TABLE "Evaluation" DROP CONSTRAINT "Evaluation_areaId_fkey";

-- DropForeignKey
ALTER TABLE "Evaluation" DROP CONSTRAINT "Evaluation_roomId_fkey";

-- DropForeignKey
ALTER TABLE "Room" DROP CONSTRAINT "Room_classId_fkey";

-- DropIndex
DROP INDEX "Criterion_tab_name_key";

-- DropIndex
DROP INDEX "Evaluation_areaId_createdAt_idx";

-- DropIndex
DROP INDEX "Evaluation_roomId_createdAt_idx";

-- AlterTable
ALTER TABLE "Appeal" ALTER COLUMN "originalScore" SET DATA TYPE DECIMAL(5,2),
ALTER COLUMN "newScore" SET DATA TYPE DECIMAL(5,2);

-- AlterTable
ALTER TABLE "Criterion" DROP COLUMN "tab",
ADD COLUMN     "categoryId" UUID NOT NULL,
ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "sortOrder" INTEGER NOT NULL DEFAULT 0,
ALTER COLUMN "maxScore" SET DATA TYPE DECIMAL(5,2);

-- AlterTable
ALTER TABLE "Evaluation" DROP COLUMN "areaId",
DROP COLUMN "roomId",
DROP COLUMN "tab",
ADD COLUMN     "categoryId" UUID NOT NULL,
ADD COLUMN     "categoryName" TEXT NOT NULL,
ADD COLUMN     "deduction" DECIMAL(5,2) NOT NULL,
ADD COLUMN     "details" JSONB NOT NULL,
ADD COLUMN     "targetId" UUID,
ADD COLUMN     "targetName" TEXT NOT NULL,
ALTER COLUMN "maxScore" SET DATA TYPE DECIMAL(5,2),
ALTER COLUMN "score" SET DATA TYPE DECIMAL(5,2);

-- AlterTable
ALTER TABLE "User" DROP COLUMN "autoScore";

-- DropTable
DROP TABLE "AiUsage";

-- DropTable
DROP TABLE "Area";

-- DropTable
DROP TABLE "Room";

-- DropEnum
DROP TYPE "AiUsageKind";

-- DropEnum
DROP TYPE "RoomKind";

-- DropEnum
DROP TYPE "ScoringTab";

-- CreateTable
CREATE TABLE "ScoringCategory" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "targetKind" "TargetKind" NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScoringCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScoringTarget" (
    "id" UUID NOT NULL,
    "categoryId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "classId" UUID,
    "scoringEnabled" BOOLEAN NOT NULL DEFAULT true,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScoringTarget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeductionLevel" (
    "id" UUID NOT NULL,
    "criterionId" UUID NOT NULL,
    "code" TEXT,
    "description" TEXT NOT NULL,
    "points" DECIMAL(5,2) NOT NULL,
    "unit" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "DeductionLevel_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ScoringTarget_categoryId_idx" ON "ScoringTarget"("categoryId");

-- CreateIndex
CREATE INDEX "ScoringTarget_classId_idx" ON "ScoringTarget"("classId");

-- CreateIndex
CREATE INDEX "DeductionLevel_criterionId_sortOrder_idx" ON "DeductionLevel"("criterionId", "sortOrder");

-- CreateIndex
CREATE INDEX "Criterion_categoryId_sortOrder_idx" ON "Criterion"("categoryId", "sortOrder");

-- CreateIndex
CREATE INDEX "Evaluation_targetId_createdAt_idx" ON "Evaluation"("targetId", "createdAt");

-- CreateIndex
CREATE INDEX "Evaluation_categoryId_createdAt_idx" ON "Evaluation"("categoryId", "createdAt");

-- AddForeignKey
ALTER TABLE "ScoringTarget" ADD CONSTRAINT "ScoringTarget_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ScoringCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScoringTarget" ADD CONSTRAINT "ScoringTarget_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Criterion" ADD CONSTRAINT "Criterion_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ScoringCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeductionLevel" ADD CONSTRAINT "DeductionLevel_criterionId_fkey" FOREIGN KEY ("criterionId") REFERENCES "Criterion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ScoringCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "ScoringTarget"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Ràng buộc viết tay
ALTER TABLE "Appeal" ADD CONSTRAINT appeal_resolution CHECK (
  ("status"='OPEN'     AND "resolvedAt" IS NULL     AND "newScore" IS NULL) OR
  ("status"='ACCEPTED' AND "resolvedAt" IS NOT NULL AND "newScore" IS NOT NULL) OR
  ("status"='REJECTED' AND "resolvedAt" IS NOT NULL AND "newScore" IS NULL AND "resolutionNote" IS NOT NULL));
ALTER TABLE "Criterion" ADD CONSTRAINT criterion_max CHECK ("maxScore" > 0 AND "maxScore" <= 100 AND mod("maxScore" * 4, 1) = 0);
ALTER TABLE "DeductionLevel" ADD CONSTRAINT deduction_points CHECK ("points" > 0 AND "points" <= 100 AND mod("points" * 4, 1) = 0);
ALTER TABLE "Evaluation" ADD CONSTRAINT evaluation_target CHECK (
  ("classId" IS NOT NULL AND "targetId" IS NULL) OR ("classId" IS NULL AND "targetId" IS NOT NULL));
ALTER TABLE "Evaluation" ADD CONSTRAINT evaluation_deduction CHECK ("deduction" >= 0 AND "deduction" = "maxScore" - "score");
CREATE UNIQUE INDEX category_name_active ON "ScoringCategory"(lower("name")) WHERE "deletedAt" IS NULL;
CREATE UNIQUE INDEX target_name_active ON "ScoringTarget"("categoryId", lower("name")) WHERE "deletedAt" IS NULL;
CREATE UNIQUE INDEX criterion_name_active ON "Criterion"("categoryId", lower("name")) WHERE "deletedAt" IS NULL;
