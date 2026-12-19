-- Shared rate-limit counters (Dec 2026), used by login / signup / forgot-password.
-- Kept in the database so every app container counts together and a restart
-- does not reset the count. Deliberately NO realtime trigger: nothing in the UI
-- reads this table and every login attempt writes to it.
CREATE TABLE "RateLimitBucket" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "resetAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RateLimitBucket_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "RateLimitBucket_resetAt_idx" ON "RateLimitBucket"("resetAt");
