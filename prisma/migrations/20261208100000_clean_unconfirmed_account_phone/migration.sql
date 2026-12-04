-- Unfinished sign-ups no longer hold a phone number: drop the leftovers of the
-- first version, which reserved the number as soon as the sign-up started.
DELETE FROM "AccountPhone" WHERE "confirmedAt" IS NULL;
