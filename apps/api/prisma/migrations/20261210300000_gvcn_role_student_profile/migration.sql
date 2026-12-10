-- D-105/D-106: vai trò Giáo viên chủ nhiệm và Hồ sơ học sinh.
ALTER TYPE "Role" ADD VALUE 'HOMEROOM_TEACHER';

CREATE TYPE "Gender" AS ENUM ('MALE', 'FEMALE');

CREATE TABLE "StudentProfile" (
    "userId" UUID NOT NULL,
    "gender" "Gender" NOT NULL,
    "dateOfBirth" DATE NOT NULL,
    "ethnicity" TEXT NOT NULL,
    "nationalId" TEXT NOT NULL,
    "phone" TEXT,
    "parentPhone" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentProfile_pkey" PRIMARY KEY ("userId")
);

CREATE UNIQUE INDEX "StudentProfile_nationalId_key" ON "StudentProfile"("nationalId");

ALTER TABLE "StudentProfile" ADD CONSTRAINT "StudentProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
