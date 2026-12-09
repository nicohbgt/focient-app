-- AlterTable: Add execution tracking (plan vs actual) & linked task sequence fields to tasks
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "plannedDateDisplay" TEXT;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "plannedStartHourDisplay" TEXT;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "plannedDurationMinutes" INTEGER;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "startedAt" TIMESTAMP(3);
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "actualDurationMinutes" INTEGER;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "rescheduleCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "lastRescheduledAt" TIMESTAMP(3);
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "linkedGroupId" TEXT;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "linkedGroupTitle" TEXT;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "dependsOnTaskId" TEXT;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "linkedOrder" INTEGER;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "tasks_userId_linkedGroupId_idx" ON "tasks"("userId", "linkedGroupId");
