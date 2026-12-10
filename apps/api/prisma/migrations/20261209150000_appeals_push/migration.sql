-- CreateEnum
CREATE TYPE "AppealStatus" AS ENUM ('OPEN', 'ACCEPTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "AppealSubmitterKind" AS ENUM ('HOMEROOM', 'MONITOR');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "isDisciplineTeacher" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Appeal" (
    "id" UUID NOT NULL,
    "evaluationId" UUID NOT NULL,
    "classId" UUID,
    "submittedById" UUID,
    "submittedByName" TEXT NOT NULL,
    "submitterKind" "AppealSubmitterKind" NOT NULL,
    "reason" TEXT NOT NULL,
    "evidenceKey" TEXT,
    "status" "AppealStatus" NOT NULL DEFAULT 'OPEN',
    "originalScore" DECIMAL(4,1) NOT NULL,
    "newScore" DECIMAL(4,1),
    "resolutionNote" TEXT,
    "resolvedById" UUID,
    "resolvedAt" TIMESTAMP(3),
    "overdueNotifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Appeal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Appeal_status_createdAt_idx" ON "Appeal"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Appeal_classId_createdAt_idx" ON "Appeal"("classId", "createdAt");

-- CreateIndex
CREATE INDEX "Appeal_evaluationId_idx" ON "Appeal"("evaluationId");

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");

-- AddForeignKey
ALTER TABLE "Appeal" ADD CONSTRAINT "Appeal_evaluationId_fkey" FOREIGN KEY ("evaluationId") REFERENCES "Evaluation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appeal" ADD CONSTRAINT "Appeal_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appeal" ADD CONSTRAINT "Appeal_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appeal" ADD CONSTRAINT "Appeal_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Ràng buộc viết tay (spec §3.1)
ALTER TABLE "Appeal" ADD CONSTRAINT appeal_reason CHECK (char_length("reason") BETWEEN 1 AND 500);
ALTER TABLE "Appeal" ADD CONSTRAINT appeal_resolution CHECK (
  ("status"='OPEN'     AND "resolvedAt" IS NULL     AND "newScore" IS NULL) OR
  ("status"='ACCEPTED' AND "resolvedAt" IS NOT NULL AND "newScore" IS NOT NULL) OR
  ("status"='REJECTED' AND "resolvedAt" IS NOT NULL AND "newScore" IS NULL AND "resolutionNote" IS NOT NULL));
CREATE UNIQUE INDEX appeal_one_open ON "Appeal"("evaluationId") WHERE "status" = 'OPEN';
CREATE INDEX appeal_overdue_due ON "Appeal"("createdAt") WHERE "status" = 'OPEN' AND "overdueNotifiedAt" IS NULL;
ALTER TABLE "User" ADD CONSTRAINT user_discipline_teacher CHECK (NOT "isDisciplineTeacher" OR "role" = 'TEACHER');
