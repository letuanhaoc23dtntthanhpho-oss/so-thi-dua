-- D-124: Thời khóa biểu theo tuần; buổi chiều 5 tiết.

-- 1) TimetableSlot.weekStart: dữ liệu cũ gán vào Thứ 2 của tuần VN hiện tại.
ALTER TABLE "TimetableSlot" ADD COLUMN "weekStart" DATE;
UPDATE "TimetableSlot"
SET "weekStart" = date_trunc('week', now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
ALTER TABLE "TimetableSlot" ALTER COLUMN "weekStart" SET NOT NULL;

DROP INDEX "TimetableSlot_classId_dayOfWeek_session_period_key";
CREATE UNIQUE INDEX "TimetableSlot_classId_weekStart_dayOfWeek_session_period_key"
  ON "TimetableSlot"("classId", "weekStart", "dayOfWeek", "session", "period");
CREATE INDEX "TimetableSlot_weekStart_idx" ON "TimetableSlot"("weekStart");

-- 2) Buổi chiều 5 tiết.
ALTER TABLE "TimetableSlot" DROP CONSTRAINT timetable_slot;
ALTER TABLE "TimetableSlot" ADD CONSTRAINT timetable_slot CHECK (
  "dayOfWeek" BETWEEN 2 AND 7 AND "period" BETWEEN 1 AND 5);

-- 3) TimetableClassWeek.
CREATE TABLE "TimetableClassWeek" (
    "classId" UUID NOT NULL,
    "weekStart" DATE NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" UUID,
    "revision" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "TimetableClassWeek_pkey" PRIMARY KEY ("classId","weekStart")
);
CREATE INDEX "TimetableClassWeek_weekStart_idx" ON "TimetableClassWeek"("weekStart");
ALTER TABLE "TimetableClassWeek" ADD CONSTRAINT "TimetableClassWeek_classId_fkey"
  FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 4) Mọi lớp đang có slot có lịch riêng của tuần đó.
INSERT INTO "TimetableClassWeek" ("classId", "weekStart", "updatedAt")
SELECT DISTINCT "classId", "weekStart", now() FROM "TimetableSlot";
