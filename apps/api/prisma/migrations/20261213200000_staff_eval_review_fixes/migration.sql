-- D-125 sửa sau review.
ALTER TABLE "StaffEvaluation" ADD COLUMN "assignRevision" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "StaffEvaluation" ADD COLUMN "firstSubmittedAt" TIMESTAMP(3);
UPDATE "StaffEvaluation" SET "firstSubmittedAt" = "submittedAt" WHERE "submittedAt" IS NOT NULL;
UPDATE "StaffEvaluation" SET "assignRevision" = "revision";

CREATE TABLE "StaffEvalConfigEvent" (
    "id" UUID NOT NULL,
    "actorId" UUID,
    "actorName" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffEvalConfigEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "StaffEvalConfigEvent_at_idx" ON "StaffEvalConfigEvent"("at");
