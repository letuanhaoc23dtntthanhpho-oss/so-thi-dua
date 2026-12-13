-- D-125: Đánh giá cán bộ quản lý, giáo viên, nhân viên.

-- CreateEnum
CREATE TYPE "StaffEvalFormula" AS ENUM ('STAFF', 'MANAGER');

-- CreateEnum
CREATE TYPE "StaffEvalStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'REVIEWED', 'APPROVED');

-- CreateEnum
CREATE TYPE "StaffEvalTaskStatus" AS ENUM ('ASSIGNED', 'PROPOSED', 'REJECTED');

-- CreateEnum
CREATE TYPE "StaffEvalStageKey" AS ENUM ('SELF', 'TEAM', 'FINAL');

-- CreateTable
CREATE TABLE "Department" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "leadId" UUID,
    "overseerId" UUID,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Department_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobPosition" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "formula" "StaffEvalFormula" NOT NULL,
    "quotaGroup" TEXT NOT NULL,
    "teamQuantities" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobPosition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffProfile" (
    "userId" UUID NOT NULL,
    "departmentId" UUID,
    "positionId" UUID,
    "isContract" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffProfile_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "WorkItem" (
    "id" UUID NOT NULL,
    "positionId" UUID NOT NULL,
    "section" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "unit" TEXT NOT NULL,
    "annualQty" DECIMAL(12,2) NOT NULL,
    "complexity" INTEGER NOT NULL,
    "coefficient" DECIMAL(8,2) NOT NULL,
    "note" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffEvaluation" (
    "id" UUID NOT NULL,
    "userId" UUID,
    "month" CHAR(7) NOT NULL,
    "status" "StaffEvalStatus" NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "fullName" TEXT NOT NULL,
    "departmentId" UUID,
    "departmentName" TEXT,
    "positionId" UUID,
    "positionName" TEXT,
    "formula" "StaffEvalFormula" NOT NULL,
    "excludedReason" TEXT,
    "returnReason" TEXT,
    "forcedFailReason" TEXT,
    "strengths" TEXT NOT NULL DEFAULT '',
    "weaknesses" TEXT NOT NULL DEFAULT '',
    "submittedAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffEvaluation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffEvalTask" (
    "id" UUID NOT NULL,
    "evaluationId" UUID NOT NULL,
    "workItemId" UUID,
    "status" "StaffEvalTaskStatus" NOT NULL DEFAULT 'ASSIGNED',
    "section" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "coefficient" DECIMAL(8,2) NOT NULL,
    "assigned" DECIMAL(12,2) NOT NULL,
    "note" TEXT,
    "rejectReason" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "StaffEvalTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffEvalStage" (
    "evaluationId" UUID NOT NULL,
    "stage" "StaffEvalStageKey" NOT NULL,
    "data" JSONB NOT NULL,
    "totals" JSONB NOT NULL,
    "comment" TEXT NOT NULL DEFAULT '',
    "changeReason" TEXT,
    "savedById" UUID,
    "savedByName" TEXT NOT NULL,
    "savedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffEvalStage_pkey" PRIMARY KEY ("evaluationId","stage")
);

-- CreateTable
CREATE TABLE "StaffEvalEvent" (
    "id" UUID NOT NULL,
    "evaluationId" UUID NOT NULL,
    "actorId" UUID,
    "actorName" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "note" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffEvalEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffEvalSetting" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "assignDay" INTEGER NOT NULL DEFAULT 5,
    "selfDay" INTEGER NOT NULL DEFAULT 2,
    "teamDay" INTEGER NOT NULL DEFAULT 5,

    CONSTRAINT "StaffEvalSetting_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Department_leadId_idx" ON "Department"("leadId");

-- CreateIndex
CREATE INDEX "Department_overseerId_idx" ON "Department"("overseerId");

-- CreateIndex
CREATE UNIQUE INDEX "JobPosition_key_key" ON "JobPosition"("key");

-- CreateIndex
CREATE INDEX "StaffProfile_departmentId_idx" ON "StaffProfile"("departmentId");

-- CreateIndex
CREATE INDEX "StaffProfile_positionId_idx" ON "StaffProfile"("positionId");

-- CreateIndex
CREATE INDEX "WorkItem_positionId_sortOrder_idx" ON "WorkItem"("positionId", "sortOrder");

-- CreateIndex
CREATE INDEX "StaffEvaluation_month_departmentId_idx" ON "StaffEvaluation"("month", "departmentId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffEvaluation_userId_month_key" ON "StaffEvaluation"("userId", "month");

-- CreateIndex
CREATE INDEX "StaffEvalTask_evaluationId_sortOrder_idx" ON "StaffEvalTask"("evaluationId", "sortOrder");

-- CreateIndex
CREATE INDEX "StaffEvalEvent_evaluationId_at_idx" ON "StaffEvalEvent"("evaluationId", "at");

-- AddForeignKey
ALTER TABLE "Department" ADD CONSTRAINT "Department_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Department" ADD CONSTRAINT "Department_overseerId_fkey" FOREIGN KEY ("overseerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffProfile" ADD CONSTRAINT "StaffProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffProfile" ADD CONSTRAINT "StaffProfile_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffProfile" ADD CONSTRAINT "StaffProfile_positionId_fkey" FOREIGN KEY ("positionId") REFERENCES "JobPosition"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkItem" ADD CONSTRAINT "WorkItem_positionId_fkey" FOREIGN KEY ("positionId") REFERENCES "JobPosition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffEvaluation" ADD CONSTRAINT "StaffEvaluation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffEvalTask" ADD CONSTRAINT "StaffEvalTask_evaluationId_fkey" FOREIGN KEY ("evaluationId") REFERENCES "StaffEvaluation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffEvalTask" ADD CONSTRAINT "StaffEvalTask_workItemId_fkey" FOREIGN KEY ("workItemId") REFERENCES "WorkItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffEvalStage" ADD CONSTRAINT "StaffEvalStage_evaluationId_fkey" FOREIGN KEY ("evaluationId") REFERENCES "StaffEvaluation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffEvalStage" ADD CONSTRAINT "StaffEvalStage_savedById_fkey" FOREIGN KEY ("savedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffEvalEvent" ADD CONSTRAINT "StaffEvalEvent_evaluationId_fkey" FOREIGN KEY ("evaluationId") REFERENCES "StaffEvaluation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffEvalEvent" ADD CONSTRAINT "StaffEvalEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Ràng buộc viết tay (Prisma không biểu diễn được).
-- Tên tổ duy nhất khi chưa xóa mềm.
CREATE UNIQUE INDEX "Department_name_live_key" ON "Department"("name") WHERE "deletedAt" IS NULL;
ALTER TABLE "StaffEvalSetting" ADD CONSTRAINT staff_eval_setting_single CHECK ("id" = 1);
ALTER TABLE "StaffEvalSetting" ADD CONSTRAINT staff_eval_setting_days CHECK (
  "assignDay" BETWEEN 1 AND 28 AND "selfDay" BETWEEN 1 AND 28 AND "teamDay" BETWEEN 1 AND 28);
ALTER TABLE "StaffEvaluation" ADD CONSTRAINT staff_evaluation_month CHECK ("month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');
