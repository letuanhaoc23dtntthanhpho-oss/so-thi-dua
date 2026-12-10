-- Giá trị enum mới chỉ dùng được sau khi migration trước commit.
-- GV đang chủ nhiệm lớp chưa xóa ⇒ vai trò Giáo viên chủ nhiệm.
UPDATE "User" SET "role" = 'HOMEROOM_TEACHER'
WHERE "role" = 'TEACHER'
  AND "id" IN (SELECT "homeroomTeacherId" FROM "Class" WHERE "homeroomTeacherId" IS NOT NULL AND "deletedAt" IS NULL);

-- GV nề nếp có thể là Giáo viên hoặc Giáo viên chủ nhiệm.
ALTER TABLE "User" DROP CONSTRAINT user_discipline_teacher;
ALTER TABLE "User" ADD CONSTRAINT user_discipline_teacher CHECK (NOT "isDisciplineTeacher" OR "role" IN ('TEACHER', 'HOMEROOM_TEACHER'));
