-- Add per-occurrence exclusion dates for recurring tasks so deleting a single day never wipes the series
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "recurrenceExcludedDates" TEXT;
