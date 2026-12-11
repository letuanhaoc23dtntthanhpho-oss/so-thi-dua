-- AlterTable: phiên cũ mặc định persistent (giữ đăng nhập, bắt đầu trượt từ lần dùng tới)
ALTER TABLE "AuthSession" ADD COLUMN "persistent" BOOLEAN NOT NULL DEFAULT true;
