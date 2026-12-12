-- Group-class waitlist. Additive only, no existing row changes.
ALTER TABLE "Course" ADD COLUMN "groupWaitlistMax" INTEGER;

CREATE TABLE "GroupWaitlistEntry" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "parentId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "offeredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GroupWaitlistEntry_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GroupWaitlistEntry_courseId_studentId_key" ON "GroupWaitlistEntry"("courseId", "studentId");
CREATE INDEX "GroupWaitlistEntry_courseId_createdAt_idx" ON "GroupWaitlistEntry"("courseId", "createdAt");
CREATE INDEX "GroupWaitlistEntry_parentId_idx" ON "GroupWaitlistEntry"("parentId");

ALTER TABLE "GroupWaitlistEntry" ADD CONSTRAINT "GroupWaitlistEntry_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GroupWaitlistEntry" ADD CONSTRAINT "GroupWaitlistEntry_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "ParentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GroupWaitlistEntry" ADD CONSTRAINT "GroupWaitlistEntry_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Realtime change feed (see 20261014090000_add_realtime_change_notify)
CREATE TRIGGER "learniee_realtime_notify"
  AFTER INSERT OR UPDATE OR DELETE ON "GroupWaitlistEntry"
  FOR EACH ROW EXECUTE FUNCTION "learniee_notify_change"();
