-- Additive: date/time change flow on Enrollment (teacher "Discuss a change" -> one proposal -> parent Accept/Decline, 48 h each).
ALTER TABLE "Enrollment" ADD COLUMN "changeDiscussionStartedAt" TIMESTAMP(3);
ALTER TABLE "Enrollment" ADD COLUMN "changeProposedAt" TIMESTAMP(3);
ALTER TABLE "Enrollment" ADD COLUMN "changeOldStartDate" TIMESTAMP(3);
ALTER TABLE "Enrollment" ADD COLUMN "changeOldScheduleDays" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[];
ALTER TABLE "Enrollment" ADD COLUMN "changeOldScheduleTime" TEXT;
ALTER TABLE "Enrollment" ADD COLUMN "changeOldSessionCount" INTEGER;
