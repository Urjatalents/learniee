-- Enum additions live apart from their first use (see 03-DATA-MODEL.md).
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'ENROLLMENT_CHANGE_DISCUSSION';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'ENROLLMENT_CHANGE_EXPIRED';
