-- CreateEnum
CREATE TYPE "ScoringTab" AS ENUM ('DORM', 'AREA', 'CLASS');

-- CreateEnum
CREATE TYPE "RoomKind" AS ENUM ('DORM', 'FUNCTIONAL');

-- CreateEnum
CREATE TYPE "RequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- DropIndex
DROP INDEX "Class_name_key";

-- AlterTable
ALTER TABLE "Class" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "deletedById" UUID,
ADD COLUMN     "homeroomTeacherId" UUID,
ADD COLUMN     "monitorId" UUID;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "departmentId" UUID,
ADD COLUMN     "lockedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Department" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "leaderId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Department_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Room" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "RoomKind" NOT NULL DEFAULT 'DORM',
    "scoringEnabled" BOOLEAN NOT NULL DEFAULT true,
    "classId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Room_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Area" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "classId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Area_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Criterion" (
    "id" UUID NOT NULL,
    "tab" "ScoringTab" NOT NULL,
    "name" TEXT NOT NULL,
    "maxScore" DECIMAL(4,1) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Criterion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassChangeRequest" (
    "id" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "fromClassId" UUID,
    "toClassId" UUID NOT NULL,
    "status" "RequestStatus" NOT NULL DEFAULT 'PENDING',
    "decidedById" UUID,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClassChangeRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Department_name_key" ON "Department"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Department_leaderId_key" ON "Department"("leaderId");

-- CreateIndex
CREATE UNIQUE INDEX "Room_name_key" ON "Room"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Area_name_key" ON "Area"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Criterion_tab_name_key" ON "Criterion"("tab", "name");

-- CreateIndex
CREATE INDEX "ClassChangeRequest_toClassId_status_idx" ON "ClassChangeRequest"("toClassId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Class_monitorId_key" ON "Class"("monitorId");

-- CreateIndex
CREATE INDEX "User_departmentId_idx" ON "User"("departmentId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Department" ADD CONSTRAINT "Department_leaderId_fkey" FOREIGN KEY ("leaderId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Class" ADD CONSTRAINT "Class_homeroomTeacherId_fkey" FOREIGN KEY ("homeroomTeacherId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Class" ADD CONSTRAINT "Class_monitorId_fkey" FOREIGN KEY ("monitorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Room" ADD CONSTRAINT "Room_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Area" ADD CONSTRAINT "Area_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassChangeRequest" ADD CONSTRAINT "ClassChangeRequest_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassChangeRequest" ADD CONSTRAINT "ClassChangeRequest_fromClassId_fkey" FOREIGN KEY ("fromClassId") REFERENCES "Class"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassChangeRequest" ADD CONSTRAINT "ClassChangeRequest_toClassId_fkey" FOREIGN KEY ("toClassId") REFERENCES "Class"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassChangeRequest" ADD CONSTRAINT "ClassChangeRequest_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Ràng buộc viết tay (spec §3.1)
ALTER TABLE "Criterion" ADD CONSTRAINT criterion_max CHECK ("maxScore" > 0 AND "maxScore" <= 100 AND mod("maxScore" * 2, 1) = 0);
CREATE UNIQUE INDEX ccr_one_pending ON "ClassChangeRequest"("studentId") WHERE "status" = 'PENDING';
CREATE UNIQUE INDEX class_name_active ON "Class"(lower("name")) WHERE "deletedAt" IS NULL;

-- Tên duy nhất không phân biệt hoa thường (cộng thêm @unique của Prisma)
CREATE UNIQUE INDEX "Room_name_lower_key" ON "Room"(lower("name"));
CREATE UNIQUE INDEX "Area_name_lower_key" ON "Area"(lower("name"));
CREATE UNIQUE INDEX "Department_name_lower_key" ON "Department"(lower("name"));
CREATE UNIQUE INDEX "Criterion_tab_name_lower_key" ON "Criterion"("tab", lower("name"));