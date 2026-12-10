-- Patch 11: parent leave. Additive only, no existing row changes.
CREATE TABLE "ParentLeave" (
    "id" TEXT NOT NULL,
    "parentId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ParentLeave_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ParentLeave_parentId_createdAt_idx" ON "ParentLeave"("parentId", "createdAt");
CREATE INDEX "ParentLeave_studentId_endDate_idx" ON "ParentLeave"("studentId", "endDate");

ALTER TABLE "ParentLeave" ADD CONSTRAINT "ParentLeave_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "ParentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ParentLeave" ADD CONSTRAINT "ParentLeave_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ClassSession" ADD COLUMN "heldForParentLeaveId" TEXT;

-- Realtime change feed (see 20261014090000_add_realtime_change_notify)
CREATE TRIGGER "learniee_realtime_notify"
  AFTER INSERT OR UPDATE OR DELETE ON "ParentLeave"
  FOR EACH ROW EXECUTE FUNCTION "learniee_notify_change"();
