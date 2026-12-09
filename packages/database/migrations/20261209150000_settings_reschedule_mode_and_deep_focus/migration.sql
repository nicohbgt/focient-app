-- AlterTable: Add adaptiveRescheduleMode to users and focusType + isDeepFocus to categories
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "adaptiveRescheduleMode" TEXT NOT NULL DEFAULT 'ask_confirmation';
ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "focusType" TEXT NOT NULL DEFAULT 'Medium';
ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "isDeepFocus" BOOLEAN NOT NULL DEFAULT false;
