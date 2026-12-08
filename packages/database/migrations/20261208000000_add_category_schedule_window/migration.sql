-- AlterTable
ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "scheduleWindow" TEXT NOT NULL DEFAULT 'active_hours';
