-- Phone login + one phone number per account (Dec 2026).
CREATE TABLE "AccountPhone" (
    "id" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "cognitoSub" TEXT,
    "role" TEXT NOT NULL,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccountPhone_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AccountPhone_phone_key" ON "AccountPhone"("phone");
CREATE UNIQUE INDEX "AccountPhone_email_key" ON "AccountPhone"("email");
CREATE UNIQUE INDEX "AccountPhone_cognitoSub_key" ON "AccountPhone"("cognitoSub");

-- Link the accounts that already exist. Oldest account wins when two share a
-- number (ON CONFLICT DO NOTHING); numbers that are not E.164 are skipped.
-- Parent/Teacher numbers were never SMS-verified; staff numbers were.
INSERT INTO "AccountPhone" ("id", "phone", "email", "cognitoSub", "role", "verified", "confirmedAt", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, p."phone", p."email", p."cognitoSub", 'parent', false, p."createdAt", now(), now()
FROM "ParentProfile" p
WHERE p."phone" ~ '^\+[1-9][0-9]{6,14}$'
ORDER BY p."createdAt"
ON CONFLICT DO NOTHING;

INSERT INTO "AccountPhone" ("id", "phone", "email", "cognitoSub", "role", "verified", "confirmedAt", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, t."phone", t."email", t."cognitoId", 'teacher', false, t."createdAt", now(), now()
FROM "Teacher" t
WHERE t."phone" ~ '^\+[1-9][0-9]{6,14}$'
ORDER BY t."createdAt"
ON CONFLICT DO NOTHING;

INSERT INTO "AccountPhone" ("id", "phone", "email", "cognitoSub", "role", "verified", "confirmedAt", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, s."phone", s."email", s."cognitoSub", lower(s."role"::text), true, s."createdAt", now(), now()
FROM "StaffAccount" s
WHERE s."phone" ~ '^\+[1-9][0-9]{6,14}$'
ORDER BY s."createdAt"
ON CONFLICT DO NOTHING;

-- Realtime change feed (see 20261014090000_add_realtime_change_notify)
CREATE TRIGGER "learniee_realtime_notify"
  AFTER INSERT OR UPDATE OR DELETE ON "AccountPhone"
  FOR EACH ROW EXECUTE FUNCTION "learniee_notify_change"();
