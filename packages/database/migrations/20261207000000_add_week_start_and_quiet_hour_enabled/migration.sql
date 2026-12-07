-- Add weekStartDay to users and quietHourEnabled to notification_preferences
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "weekStartDay" TEXT NOT NULL DEFAULT 'monday';
ALTER TABLE "notification_preferences" ADD COLUMN IF NOT EXISTS "quietHourEnabled" BOOLEAN NOT NULL DEFAULT true;
