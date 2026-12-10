-- Patch 6C: remember when a held class got its new date (nullable, additive).
ALTER TABLE "ClassSession" ADD COLUMN "newDatePickedAt" TIMESTAMP(3);
