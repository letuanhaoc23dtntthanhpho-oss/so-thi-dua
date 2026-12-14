-- CreateEnum
CREATE TYPE "StaffEvalRank" AS ENUM ('EXCELLENT', 'GOOD', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "StaffEvalAppealStatus" AS ENUM ('OPEN', 'ACCEPTED', 'REJECTED');

-- CreateTable
CREATE TABLE "StaffEvalPeriod" (
    "periodKey" VARCHAR(7) NOT NULL,
    "quotaPct" INTEGER NOT NULL DEFAULT 20,
    "quotaNote" TEXT,
    "schoolRank" "StaffEvalRank",
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffEvalPeriod_pkey" PRIMARY KEY ("periodKey")
);

-- CreateTable
CREATE TABLE "StaffEvalSummary" (
    "id" UUID NOT NULL,
    "userId" UUID,
    "periodKey" VARCHAR(7) NOT NULL,
    "fullName" TEXT NOT NULL,
    "departmentId" UUID,
    "departmentName" TEXT,
    "positionName" TEXT,
    "quotaGroup" TEXT NOT NULL,
    "selfRank" "StaffEvalRank",
    "selfRankAt" TIMESTAMP(3),
    "finalRank" "StaffEvalRank",
    "finalReason" TEXT,
    "average" DECIMAL(5,2),
    "monthCount" INTEGER NOT NULL DEFAULT 0,
    "months" JSONB NOT NULL DEFAULT '[]',
    "decidedById" UUID,
    "decidedByName" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffEvalSummary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffEvalSummaryEvent" (
    "id" UUID NOT NULL,
    "summaryId" UUID NOT NULL,
    "actorId" UUID,
    "actorName" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "note" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffEvalSummaryEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffEvalAppeal" (
    "id" UUID NOT NULL,
    "evaluationId" UUID,
    "summaryId" UUID,
    "userId" UUID,
    "fullName" TEXT NOT NULL,
    "departmentName" TEXT,
    "content" TEXT NOT NULL,
    "status" "StaffEvalAppealStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "reply" TEXT,
    "resolvedById" UUID,
    "resolvedByName" TEXT,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "StaffEvalAppeal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffEvalReminder" (
    "key" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffEvalReminder_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "StaffEvalSummary_periodKey_idx" ON "StaffEvalSummary"("periodKey");

-- CreateIndex
CREATE UNIQUE INDEX "StaffEvalSummary_userId_periodKey_key" ON "StaffEvalSummary"("userId", "periodKey");

-- CreateIndex
CREATE INDEX "StaffEvalSummaryEvent_summaryId_at_idx" ON "StaffEvalSummaryEvent"("summaryId", "at");

-- CreateIndex
CREATE INDEX "StaffEvalAppeal_status_dueAt_idx" ON "StaffEvalAppeal"("status", "dueAt");

-- CreateIndex
CREATE INDEX "StaffEvalAppeal_userId_idx" ON "StaffEvalAppeal"("userId");

-- CreateIndex
CREATE INDEX "StaffEvalAppeal_evaluationId_idx" ON "StaffEvalAppeal"("evaluationId");

-- CreateIndex
CREATE INDEX "StaffEvalAppeal_summaryId_idx" ON "StaffEvalAppeal"("summaryId");

-- CreateIndex
CREATE INDEX "StaffEvalReminder_sentAt_idx" ON "StaffEvalReminder"("sentAt");

-- AddForeignKey
ALTER TABLE "StaffEvalSummary" ADD CONSTRAINT "StaffEvalSummary_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffEvalSummaryEvent" ADD CONSTRAINT "StaffEvalSummaryEvent_summaryId_fkey" FOREIGN KEY ("summaryId") REFERENCES "StaffEvalSummary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffEvalAppeal" ADD CONSTRAINT "StaffEvalAppeal_evaluationId_fkey" FOREIGN KEY ("evaluationId") REFERENCES "StaffEvaluation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffEvalAppeal" ADD CONSTRAINT "StaffEvalAppeal_summaryId_fkey" FOREIGN KEY ("summaryId") REFERENCES "StaffEvalSummary"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffEvalAppeal" ADD CONSTRAINT "StaffEvalAppeal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Kiến nghị gắn với đúng một phiếu tháng hoặc một kết quả xếp loại.
ALTER TABLE "StaffEvalAppeal" ADD CONSTRAINT "StaffEvalAppeal_target_check" CHECK (num_nonnulls("evaluationId", "summaryId") = 1);
CREATE UNIQUE INDEX "StaffEvalAppeal_open_evaluation_key" ON "StaffEvalAppeal"("evaluationId") WHERE "status" = 'OPEN';
CREATE UNIQUE INDEX "StaffEvalAppeal_open_summary_key" ON "StaffEvalAppeal"("summaryId") WHERE "status" = 'OPEN';
ALTER TABLE "StaffEvalPeriod" ADD CONSTRAINT "StaffEvalPeriod_quota_check" CHECK ("quotaPct" IN (20, 25));
