-- Patch 4C (group waitlist): enum additions only; first use is in application code,
-- never in this migration.
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'GROUP_WAITLIST_SEAT_OFFERED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'GROUP_WAITLIST_OFFER_EXPIRED';
