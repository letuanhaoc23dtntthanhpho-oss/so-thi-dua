-- CreateEnum
CREATE TYPE "AttachmentPreviewState" AS ENUM ('NONE', 'PENDING', 'READY', 'FAILED');

-- AlterTable
ALTER TABLE "AnnouncementAttachment" ADD COLUMN     "previewAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "previewKey" TEXT,
ADD COLUMN     "previewState" "AttachmentPreviewState" NOT NULL DEFAULT 'NONE';

-- CreateIndex
CREATE INDEX "AnnouncementAttachment_previewState_idx" ON "AnnouncementAttachment"("previewState");

-- Tệp Office đã đính kèm trước đây: xếp hàng chuyển sang PDF (D-128).
UPDATE "AnnouncementAttachment" SET "previewState" = 'PENDING'
WHERE "mimeType" IN (
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation'
);
