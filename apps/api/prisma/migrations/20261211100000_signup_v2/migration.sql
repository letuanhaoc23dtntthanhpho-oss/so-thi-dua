-- CreateEnum
CREATE TYPE "SignupVia" AS ENUM ('EMAIL', 'GOOGLE');

-- AlterTable
ALTER TABLE "AuthSession" ADD COLUMN     "reauthAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "googleSub" TEXT,
ALTER COLUMN "passwordHash" DROP NOT NULL,
ALTER COLUMN "status" SET DEFAULT 'PENDING';

-- CreateTable
CREATE TABLE "SignupVerification" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "codeHash" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "via" "SignupVia" NOT NULL DEFAULT 'EMAIL',
    "googleSub" TEXT,
    "googleName" TEXT,
    "ticketHash" TEXT,
    "ticketExpiresAt" TIMESTAMP(3),
    "consumedAt" TIMESTAMP(3),
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SignupVerification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SignupVerification_ticketHash_key" ON "SignupVerification"("ticketHash");

-- CreateIndex
CREATE INDEX "SignupVerification_email_createdAt_idx" ON "SignupVerification"("email", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "User_googleSub_key" ON "User"("googleSub");


-- Bỏ tài khoản chưa xác minh email (luồng mới xác minh trước khi tạo tài khoản); cascade như job unverifiedAccountsStep
DELETE FROM "User" WHERE "status" = 'UNVERIFIED';
