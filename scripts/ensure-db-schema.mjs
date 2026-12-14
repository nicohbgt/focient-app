#!/usr/bin/env node
/**
 * Build-time Idempotent PostgreSQL Schema Synchronizer for FoCient.
 * Checks `information_schema.columns` first (read-only) and only runs additive
 * `ADD COLUMN IF NOT EXISTS` statements for columns that are genuinely missing.
 * Tries DIRECT_URL first (best for DDL) then falls back to DATABASE_URL (IPv4 pooler
 * on Vercel build containers where IPv6 direct port 5432 may be unreachable).
 * Safely exits 0 when PostgreSQL is unconfigured or unreachable in offline builds.
 */
import { PrismaClient } from '@prisma/client';

function normalizeConnectionUrl(rawUrl) {
  let connectionUrl = rawUrl.trim();
  try {
    const parsed = new URL(connectionUrl);
    if (parsed.port === '6543' || parsed.hostname.includes('pooler.supabase.com')) {
      if (!parsed.searchParams.has('pgbouncer')) parsed.searchParams.set('pgbouncer', 'true');
      if (!parsed.searchParams.has('connection_limit')) parsed.searchParams.set('connection_limit', '1');
      connectionUrl = parsed.toString();
    }
  } catch {
    // Keep original URL if URL parser fails
  }
  return connectionUrl;
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timeout after ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

const candidates = [process.env.DIRECT_URL, process.env.DATABASE_URL]
  .filter((u) => typeof u === 'string' && /^postgres(ql)?:\/\//i.test(u.trim()))
  .map(normalizeConnectionUrl);

const uniqueCandidates = [...new Set(candidates)];

if (uniqueCandidates.length === 0) {
  console.log('[ensure-db-schema] No PostgreSQL DATABASE_URL configured; skipping build-time schema sync.');
  process.exit(0);
}

const REQUIREMENTS = [
  { table: 'users', column: 'avatarUrl', ddl: `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "avatarUrl" TEXT` },
  { table: 'users', column: 'provider', ddl: `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "provider" TEXT DEFAULT 'credentials'` },
  { table: 'users', column: 'weekStartDay', ddl: `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "weekStartDay" TEXT NOT NULL DEFAULT 'monday'` },
  { table: 'notification_preferences', column: 'quietHourEnabled', ddl: `ALTER TABLE "notification_preferences" ADD COLUMN IF NOT EXISTS "quietHourEnabled" BOOLEAN NOT NULL DEFAULT true` },
  { table: 'tasks', column: 'isRecurring', ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "isRecurring" BOOLEAN NOT NULL DEFAULT false` },
  { table: 'tasks', column: 'recurrencePattern', ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "recurrencePattern" TEXT` },
  { table: 'tasks', column: 'recurrenceDays', ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "recurrenceDays" TEXT` },
  { table: 'tasks', column: 'recurrenceExcludedDates', ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "recurrenceExcludedDates" TEXT` },
  { table: 'categories', column: 'scheduleWindow', ddl: `ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "scheduleWindow" TEXT NOT NULL DEFAULT 'active_hours'` },
  { table: 'tasks', column: 'plannedDateDisplay', ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "plannedDateDisplay" TEXT` },
  { table: 'tasks', column: 'plannedStartHourDisplay', ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "plannedStartHourDisplay" TEXT` },
  { table: 'tasks', column: 'plannedDurationMinutes', ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "plannedDurationMinutes" INTEGER` },
  { table: 'tasks', column: 'startedAt', ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "startedAt" TIMESTAMP(3)` },
  { table: 'tasks', column: 'actualDurationMinutes', ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "actualDurationMinutes" INTEGER` },
  { table: 'tasks', column: 'rescheduleCount', ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "rescheduleCount" INTEGER NOT NULL DEFAULT 0` },
  { table: 'tasks', column: 'lastRescheduledAt', ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "lastRescheduledAt" TIMESTAMP(3)` },
  { table: 'tasks', column: 'linkedGroupId', ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "linkedGroupId" TEXT` },
  { table: 'tasks', column: 'linkedGroupTitle', ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "linkedGroupTitle" TEXT` },
  { table: 'tasks', column: 'dependsOnTaskId', ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "dependsOnTaskId" TEXT` },
  { table: 'tasks', column: 'linkedOrder', ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "linkedOrder" INTEGER` },
  { table: 'users', column: 'adaptiveRescheduleMode', ddl: `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "adaptiveRescheduleMode" TEXT NOT NULL DEFAULT 'ask_confirmation'` },
  { table: 'categories', column: 'focusType', ddl: `ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "focusType" TEXT NOT NULL DEFAULT 'Medium'` },
  { table: 'categories', column: 'isDeepFocus', ddl: `ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "isDeepFocus" BOOLEAN NOT NULL DEFAULT false` },
];

const INDEX_STATEMENTS = [
  `CREATE INDEX IF NOT EXISTS "tasks_userId_linkedGroupId_idx" ON "tasks"("userId", "linkedGroupId")`,
];

let synced = false;

for (const connectionUrl of uniqueCandidates) {
  const prisma = new PrismaClient({
    datasources: { db: { url: connectionUrl } },
  });

  try {
    const existingRows = await withTimeout(
      prisma.$queryRawUnsafe(
        `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name IN ('users', 'notification_preferences', 'tasks', 'categories')`
      ),
      10000
    );
    const existingSet = new Set(existingRows.map((row) => `${row.table_name}.${row.column_name}`));
    const missing = REQUIREMENTS.filter((req) => !existingSet.has(`${req.table}.${req.column}`));

    if (missing.length === 0) {
      console.log('[ensure-db-schema] Verified all required PostgreSQL schema columns exist.');
      synced = true;
      break;
    }

    let allApplied = true;
    for (const req of missing) {
      try {
        await withTimeout(prisma.$executeRawUnsafe(req.ddl), 10000);
      } catch (stmtErr) {
        allApplied = false;
        console.warn(`[ensure-db-schema] Statement skipped (${req.table}.${req.column}):`, stmtErr?.message || stmtErr);
      }
    }

    if (allApplied) {
      for (const idxStmt of INDEX_STATEMENTS) {
        try {
          await withTimeout(prisma.$executeRawUnsafe(idxStmt), 10000);
        } catch (idxErr) {
          console.warn('[ensure-db-schema] Index creation skipped:', idxErr?.message || idxErr);
        }
      }
      console.log(`[ensure-db-schema] Applied ${missing.length} missing PostgreSQL column(s) successfully.`);
      synced = true;
      break;
    }
  } catch (err) {
    console.warn('[ensure-db-schema] Connection attempt skipped:', err?.message || err);
  } finally {
    await prisma.$disconnect().catch((disconnectErr) => {
      console.warn('[ensure-db-schema] Disconnect warning:', disconnectErr?.message || disconnectErr);
    });
  }
}

if (!synced) {
  console.warn('[ensure-db-schema] Build-time schema sync deferred (runtime self-heal will retry).');
}
