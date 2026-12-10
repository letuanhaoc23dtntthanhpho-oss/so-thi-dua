-- D-99: bỏ trọn Tổ chuyên môn và Tổ trưởng.
ALTER TABLE "User" DROP CONSTRAINT IF EXISTS "User_departmentId_fkey";
DROP INDEX IF EXISTS "User_departmentId_idx";
ALTER TABLE "User" DROP COLUMN IF EXISTS "departmentId";
DROP TABLE IF EXISTS "Department";
