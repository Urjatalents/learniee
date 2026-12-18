-- Patch 12: parent leave needs Admin approval. Additive only.
-- Leaves saved before this patch were already applied (classes moved), so they are APPROVED.
ALTER TABLE "ParentLeave" ADD COLUMN "status" "LeaveRequestStatus" NOT NULL DEFAULT 'APPROVED';
ALTER TABLE "ParentLeave" ALTER COLUMN "status" SET DEFAULT 'PENDING';
ALTER TABLE "ParentLeave" ADD COLUMN "adminNote" TEXT;
ALTER TABLE "ParentLeave" ADD COLUMN "respondedAt" TIMESTAMP(3);
ALTER TABLE "ParentLeave" ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "ParentLeave" ALTER COLUMN "updatedAt" DROP DEFAULT;

CREATE INDEX "ParentLeave_status_idx" ON "ParentLeave"("status");
