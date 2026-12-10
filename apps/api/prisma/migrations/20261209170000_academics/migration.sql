-- CreateEnum
CREATE TYPE "DaySession" AS ENUM ('MORNING', 'AFTERNOON');

-- CreateEnum
CREATE TYPE "Priority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "LeaveStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateTable
CREATE TABLE "TimetableSlot" (
    "id" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "dayOfWeek" INTEGER NOT NULL,
    "session" "DaySession" NOT NULL,
    "period" INTEGER NOT NULL,
    "subject" TEXT NOT NULL,
    "teacherId" UUID,
    "teacherName" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TimetableSlot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeaveRequest" (
    "id" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "classId" UUID,
    "reason" TEXT NOT NULL,
    "plannedOutAt" TIMESTAMP(3) NOT NULL,
    "plannedReturnAt" TIMESTAMP(3) NOT NULL,
    "status" "LeaveStatus" NOT NULL DEFAULT 'PENDING',
    "isAdHoc" BOOLEAN NOT NULL DEFAULT false,
    "createdById" UUID,
    "createdByName" TEXT NOT NULL,
    "decidedById" UUID,
    "decidedByName" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "cancelledById" UUID,
    "cancelledAt" TIMESTAMP(3),
    "outAt" TIMESTAMP(3),
    "outConfirmedById" UUID,
    "outConfirmedByName" TEXT,
    "returnedAt" TIMESTAMP(3),
    "returnConfirmedAt" TIMESTAMP(3),
    "returnConfirmedById" UUID,
    "returnConfirmedByName" TEXT,
    "overdueNotifiedAt" TIMESTAMP(3),
    "acknowledgedById" UUID,
    "acknowledgedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LeaveRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Announcement" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "priority" "Priority" NOT NULL DEFAULT 'NORMAL',
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "classId" UUID,
    "authorId" UUID,
    "authorName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Announcement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnnouncementRead" (
    "announcementId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnnouncementRead_pkey" PRIMARY KEY ("announcementId","userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "TimetableSlot_classId_dayOfWeek_session_period_key" ON "TimetableSlot"("classId", "dayOfWeek", "session", "period");

-- CreateIndex
CREATE INDEX "LeaveRequest_studentId_createdAt_idx" ON "LeaveRequest"("studentId", "createdAt");

-- CreateIndex
CREATE INDEX "LeaveRequest_classId_status_createdAt_idx" ON "LeaveRequest"("classId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "LeaveRequest_createdById_createdAt_idx" ON "LeaveRequest"("createdById", "createdAt");

-- CreateIndex
CREATE INDEX "LeaveRequest_createdAt_idx" ON "LeaveRequest"("createdAt");

-- CreateIndex
CREATE INDEX "Announcement_classId_createdAt_idx" ON "Announcement"("classId", "createdAt");

-- AddForeignKey
ALTER TABLE "TimetableSlot" ADD CONSTRAINT "TimetableSlot_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Announcement" ADD CONSTRAINT "Announcement_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnouncementRead" ADD CONSTRAINT "AnnouncementRead_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "Announcement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnouncementRead" ADD CONSTRAINT "AnnouncementRead_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Ràng buộc SQL viết tay (spec §3.1)
ALTER TABLE "Announcement" ADD CONSTRAINT announcement_text CHECK (char_length("title") BETWEEN 1 AND 200 AND char_length("body") BETWEEN 1 AND 5000);
ALTER TABLE "TimetableSlot" ADD CONSTRAINT timetable_slot CHECK (
  "dayOfWeek" BETWEEN 2 AND 7 AND (
   ("session"='MORNING' AND "period" BETWEEN 1 AND 5) OR ("session"='AFTERNOON' AND "period" BETWEEN 1 AND 4)));
ALTER TABLE "LeaveRequest" ADD CONSTRAINT leave_planned CHECK ("plannedReturnAt" > "plannedOutAt");
ALTER TABLE "LeaveRequest" ADD CONSTRAINT leave_reason CHECK (char_length("reason") BETWEEN 1 AND 500);
ALTER TABLE "LeaveRequest" ADD CONSTRAINT leave_status_fields CHECK (
  ("status"='PENDING'   AND "decidedAt" IS NULL AND "cancelledAt" IS NULL AND NOT "isAdHoc") OR
  ("status"='APPROVED'  AND "cancelledAt" IS NULL AND ("isAdHoc" OR "decidedAt" IS NOT NULL)) OR
  ("status"='REJECTED'  AND "decidedAt" IS NOT NULL AND "decisionNote" IS NOT NULL AND "cancelledAt" IS NULL AND NOT "isAdHoc") OR
  ("status"='CANCELLED' AND "cancelledAt" IS NOT NULL AND NOT "isAdHoc"));
ALTER TABLE "LeaveRequest" ADD CONSTRAINT leave_adhoc CHECK (NOT "isAdHoc" OR ("status"='APPROVED' AND "decidedAt" IS NULL AND "outAt" IS NOT NULL));
ALTER TABLE "LeaveRequest" ADD CONSTRAINT leave_ack_adhoc CHECK ("acknowledgedAt" IS NULL OR "isAdHoc");
ALTER TABLE "LeaveRequest" ADD CONSTRAINT leave_out_approved CHECK ("outAt" IS NULL OR "status"='APPROVED');
ALTER TABLE "LeaveRequest" ADD CONSTRAINT leave_return_after_out CHECK ("returnedAt" IS NULL OR ("outAt" IS NOT NULL AND "returnedAt" >= "outAt"));
ALTER TABLE "LeaveRequest" ADD CONSTRAINT leave_out_confirmer CHECK (("outAt" IS NULL) = ("outConfirmedByName" IS NULL));
ALTER TABLE "LeaveRequest" ADD CONSTRAINT leave_return_confirmer CHECK (
  ("returnedAt" IS NULL) = ("returnConfirmedByName" IS NULL) AND ("returnedAt" IS NULL) = ("returnConfirmedAt" IS NULL));
CREATE UNIQUE INDEX leave_one_outside ON "LeaveRequest"("studentId") WHERE "outAt" IS NOT NULL AND "returnedAt" IS NULL;
CREATE INDEX leave_outside_due ON "LeaveRequest"("plannedReturnAt") WHERE "outAt" IS NOT NULL AND "returnedAt" IS NULL;
CREATE INDEX leave_approved_waiting ON "LeaveRequest"("plannedOutAt") WHERE "status"='APPROVED' AND "outAt" IS NULL;