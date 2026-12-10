-- Bỏ tính năng Quiz AI (D-35): xóa lượt dùng cũ rồi thu hẹp enum.
DELETE FROM "AiUsage" WHERE "kind" = 'QUIZ';

-- AlterEnum
BEGIN;
CREATE TYPE "AiUsageKind_new" AS ENUM ('SCORING');
ALTER TABLE "AiUsage" ALTER COLUMN "kind" TYPE "AiUsageKind_new" USING ("kind"::text::"AiUsageKind_new");
ALTER TYPE "AiUsageKind" RENAME TO "AiUsageKind_old";
ALTER TYPE "AiUsageKind_new" RENAME TO "AiUsageKind";
DROP TYPE "public"."AiUsageKind_old";
COMMIT;
