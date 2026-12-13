-- Patch 4C (group waitlist). Additive only: one nullable Course column, one enum, one table.

-- AlterTable
ALTER TABLE "Course" ADD COLUMN "groupWaitlistLimit" INTEGER;

-- CreateEnum
CREATE TYPE "GroupWaitlistStatus" AS ENUM ('WAITING', 'OFFERED', 'ENROLLED', 'EXPIRED', 'CANCELLED');

-- CreateTable
CREATE TABLE "GroupWaitlistEntry" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "parentId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "status" "GroupWaitlistStatus" NOT NULL DEFAULT 'WAITING',
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "offeredAt" TIMESTAMP(3),
    "offerExpiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GroupWaitlistEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GroupWaitlistEntry_courseId_studentId_key" ON "GroupWaitlistEntry"("courseId", "studentId");
CREATE INDEX "GroupWaitlistEntry_courseId_status_joinedAt_idx" ON "GroupWaitlistEntry"("courseId", "status", "joinedAt");
CREATE INDEX "GroupWaitlistEntry_parentId_idx" ON "GroupWaitlistEntry"("parentId");
CREATE INDEX "GroupWaitlistEntry_status_offerExpiresAt_idx" ON "GroupWaitlistEntry"("status", "offerExpiresAt");

-- AddForeignKey
ALTER TABLE "GroupWaitlistEntry" ADD CONSTRAINT "GroupWaitlistEntry_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GroupWaitlistEntry" ADD CONSTRAINT "GroupWaitlistEntry_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "ParentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GroupWaitlistEntry" ADD CONSTRAINT "GroupWaitlistEntry_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Realtime change feed (see 20261014090000_add_realtime_change_notify)
CREATE TRIGGER "learniee_realtime_notify"
  AFTER INSERT OR UPDATE OR DELETE ON "GroupWaitlistEntry"
  FOR EACH ROW EXECUTE FUNCTION "learniee_notify_change"();
