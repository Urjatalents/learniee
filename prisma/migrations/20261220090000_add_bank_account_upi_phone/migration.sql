-- Optional UPI-linked mobile number on a teacher bank account (manual-transfer fallback).
ALTER TABLE "BankAccount" ADD COLUMN "upiPhone" TEXT;
