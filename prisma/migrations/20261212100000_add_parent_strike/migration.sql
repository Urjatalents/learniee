-- Patch 6B: parent strikes. Additive only, no existing row changes.
CREATE TABLE "ParentStrike" (
    "id" TEXT NOT NULL,
    "parentId" TEXT NOT NULL,
    "classSessionId" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "missedStartsAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "waivedAt" TIMESTAMP(3),
    "waivedBySub" TEXT,
    "waivedByName" TEXT,
    "waiveReason" TEXT,

    CONSTRAINT "ParentStrike_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ParentStrike_classSessionId_missedStartsAt_key" ON "ParentStrike"("classSessionId", "missedStartsAt");
CREATE INDEX "ParentStrike_cycleId_waivedAt_idx" ON "ParentStrike"("cycleId", "waivedAt");
CREATE INDEX "ParentStrike_parentId_createdAt_idx" ON "ParentStrike"("parentId", "createdAt");

ALTER TABLE "ParentStrike" ADD CONSTRAINT "ParentStrike_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "ParentProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ParentStrike" ADD CONSTRAINT "ParentStrike_classSessionId_fkey" FOREIGN KEY ("classSessionId") REFERENCES "ClassSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Realtime change feed (see 20261014090000_add_realtime_change_notify)
CREATE TRIGGER "learniee_realtime_notify"
  AFTER INSERT OR UPDATE OR DELETE ON "ParentStrike"
  FOR EACH ROW EXECUTE FUNCTION "learniee_notify_change"();
