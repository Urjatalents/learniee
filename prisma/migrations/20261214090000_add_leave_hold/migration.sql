-- Patch 10: a class held for the parent's new date after teacher leave (nullable / defaulted, additive).
ALTER TABLE "ClassSession" ADD COLUMN "heldForLeaveAt" TIMESTAMP(3);
ALTER TABLE "ClassSession" ADD COLUMN "heldForLeaveId" TEXT;
ALTER TABLE "ClassSession" ADD COLUMN "leaveHoldReminderTier" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX "ClassSession_status_heldForLeaveAt_idx" ON "ClassSession"("status", "heldForLeaveAt");
