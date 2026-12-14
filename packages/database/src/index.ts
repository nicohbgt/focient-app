import { PrismaClient } from '@prisma/client';

/**
 * Normalizes PostgreSQL connection URLs for Supabase Transaction Pooler compatibility.
 * Prevents `42P05: prepared statement "s0" already exists` when connecting through
 * Supabase PgBouncer (`pooler.supabase.com` / port `6543`) in serverless runtimes.
 */
export function normalizeDatabaseUrl(rawUrl?: string): string | undefined {
  if (!rawUrl || !rawUrl.trim()) return undefined;
  const trimmed = rawUrl.trim();
  if (!/^postgres(ql)?:\/\//i.test(trimmed)) return trimmed;

  try {
    const parsed = new URL(trimmed);
    const isSupabasePooler =
      parsed.port === '6543' ||
      parsed.hostname.includes('pooler.supabase.com') ||
      parsed.searchParams.get('pgbouncer') === 'true';

    if (isSupabasePooler) {
      if (!parsed.searchParams.has('pgbouncer')) {
        parsed.searchParams.set('pgbouncer', 'true');
      }
      if (!parsed.searchParams.has('connection_limit')) {
        parsed.searchParams.set('connection_limit', '1');
      }
    }
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

const normalizedUrl = normalizeDatabaseUrl(process.env.DATABASE_URL);

/**
 * Global Prisma Client singleton for the FoCient application.
 * Prevents multiple instance leaks during development hot-reloads.
 */
declare global {
  // eslint-disable-next-line no-var
  var prismaGlobal: PrismaClient | undefined;
  // eslint-disable-next-line no-var
  var prismaSchemaReady: boolean | undefined;
  // eslint-disable-next-line no-var
  var prismaSchemaPromise: Promise<void> | undefined;
  // eslint-disable-next-line no-var
  var prismaSchemaRetryAfter: number | undefined;
}

export const prisma =
  globalThis.prismaGlobal ??
  new PrismaClient({
    ...(normalizedUrl ? { datasources: { db: { url: normalizedUrl } } } : {}),
    log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
  });

globalThis.prismaGlobal = prisma;

export interface SchemaColumnRequirement {
  table: string;
  column: string;
  ddl: string;
}

/**
 * Idempotent DDL specifications ensuring additive columns introduced in recent releases
 * exist in production Supabase PostgreSQL even when Vercel deploys without running
 * `prisma migrate deploy`.
 */
export const SCHEMA_COLUMN_REQUIREMENTS: readonly SchemaColumnRequirement[] = [
  {
    table: 'users',
    column: 'avatarUrl',
    ddl: `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "avatarUrl" TEXT`,
  },
  {
    table: 'users',
    column: 'provider',
    ddl: `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "provider" TEXT DEFAULT 'credentials'`,
  },
  {
    table: 'users',
    column: 'weekStartDay',
    ddl: `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "weekStartDay" TEXT NOT NULL DEFAULT 'monday'`,
  },
  {
    table: 'notification_preferences',
    column: 'quietHourEnabled',
    ddl: `ALTER TABLE "notification_preferences" ADD COLUMN IF NOT EXISTS "quietHourEnabled" BOOLEAN NOT NULL DEFAULT true`,
  },
  {
    table: 'tasks',
    column: 'isRecurring',
    ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "isRecurring" BOOLEAN NOT NULL DEFAULT false`,
  },
  {
    table: 'tasks',
    column: 'recurrencePattern',
    ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "recurrencePattern" TEXT`,
  },
  {
    table: 'tasks',
    column: 'recurrenceDays',
    ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "recurrenceDays" TEXT`,
  },
  {
    table: 'tasks',
    column: 'recurrenceExcludedDates',
    ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "recurrenceExcludedDates" TEXT`,
  },
  {
    table: 'categories',
    column: 'scheduleWindow',
    ddl: `ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "scheduleWindow" TEXT NOT NULL DEFAULT 'active_hours'`,
  },
  {
    table: 'tasks',
    column: 'plannedDateDisplay',
    ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "plannedDateDisplay" TEXT`,
  },
  {
    table: 'tasks',
    column: 'plannedStartHourDisplay',
    ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "plannedStartHourDisplay" TEXT`,
  },
  {
    table: 'tasks',
    column: 'plannedDurationMinutes',
    ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "plannedDurationMinutes" INTEGER`,
  },
  {
    table: 'tasks',
    column: 'startedAt',
    ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "startedAt" TIMESTAMP(3)`,
  },
  {
    table: 'tasks',
    column: 'actualDurationMinutes',
    ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "actualDurationMinutes" INTEGER`,
  },
  {
    table: 'tasks',
    column: 'rescheduleCount',
    ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "rescheduleCount" INTEGER NOT NULL DEFAULT 0`,
  },
  {
    table: 'tasks',
    column: 'lastRescheduledAt',
    ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "lastRescheduledAt" TIMESTAMP(3)`,
  },
  {
    table: 'tasks',
    column: 'linkedGroupId',
    ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "linkedGroupId" TEXT`,
  },
  {
    table: 'tasks',
    column: 'linkedGroupTitle',
    ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "linkedGroupTitle" TEXT`,
  },
  {
    table: 'tasks',
    column: 'dependsOnTaskId',
    ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "dependsOnTaskId" TEXT`,
  },
  {
    table: 'tasks',
    column: 'linkedOrder',
    ddl: `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "linkedOrder" INTEGER`,
  },
  {
    table: 'users',
    column: 'adaptiveRescheduleMode',
    ddl: `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "adaptiveRescheduleMode" TEXT NOT NULL DEFAULT 'ask_confirmation'`,
  },
  {
    table: 'categories',
    column: 'focusType',
    ddl: `ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "focusType" TEXT NOT NULL DEFAULT 'Medium'`,
  },
  {
    table: 'categories',
    column: 'isDeepFocus',
    ddl: `ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "isDeepFocus" BOOLEAN NOT NULL DEFAULT false`,
  },
] as const;

export const SCHEMA_INDEX_STATEMENTS: readonly string[] = [
  `CREATE INDEX IF NOT EXISTS "tasks_userId_linkedGroupId_idx" ON "tasks"("userId", "linkedGroupId")`,
];

export const SCHEMA_SELF_HEAL_STATEMENTS = [
  ...SCHEMA_COLUMN_REQUIREMENTS.map((req) => req.ddl),
  ...SCHEMA_INDEX_STATEMENTS,
];

const SCHEMA_RETRY_COOLDOWN_MS = 60_000;

/**
 * Ensures required additive columns exist in PostgreSQL once per runtime cold start.
 * Performs a single read-only `information_schema.columns` check first so healthy databases
 * never acquire `ACCESS EXCLUSIVE` table locks or require DDL privileges on pooler roles.
 * Applies a 60s failure cooldown to prevent retry storms when DDL is restricted or DB is degraded.
 */
export async function ensureDatabaseSchema(): Promise<void> {
  if (!process.env.DATABASE_URL || globalThis.prismaSchemaReady) {
    return;
  }

  if (globalThis.prismaSchemaRetryAfter && Date.now() < globalThis.prismaSchemaRetryAfter) {
    return;
  }

  if (globalThis.prismaSchemaPromise) {
    return globalThis.prismaSchemaPromise;
  }

  globalThis.prismaSchemaPromise = (async () => {
    let missingRequirements: readonly SchemaColumnRequirement[] = SCHEMA_COLUMN_REQUIREMENTS;

    try {
      const existingRows = await prisma.$queryRawUnsafe<
        Array<{ table_name: string; column_name: string }>
      >(
        `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name IN ('users', 'notification_preferences', 'tasks', 'categories')`
      );
      const existingSet = new Set(
        existingRows.map((row) => `${row.table_name}.${row.column_name}`)
      );
      missingRequirements = SCHEMA_COLUMN_REQUIREMENTS.filter(
        (req) => !existingSet.has(`${req.table}.${req.column}`)
      );

      if (missingRequirements.length === 0) {
        globalThis.prismaSchemaReady = true;
        globalThis.prismaSchemaRetryAfter = undefined;
        return;
      }
    } catch (inspectErr) {
      console.warn('[database] Could not inspect information_schema.columns:', inspectErr);
    }

    let allSucceeded = true;
    for (const req of missingRequirements) {
      try {
        await prisma.$executeRawUnsafe(req.ddl);
      } catch (err) {
        allSucceeded = false;
        console.warn(`[database] Schema self-heal statement skipped (${req.ddl}):`, err);
      }
    }

    if (allSucceeded) {
      for (const idxStmt of SCHEMA_INDEX_STATEMENTS) {
        try {
          await prisma.$executeRawUnsafe(idxStmt);
        } catch (idxErr) {
          console.warn('[database] Index self-heal skipped:', idxErr);
        }
      }
      globalThis.prismaSchemaReady = true;
      globalThis.prismaSchemaRetryAfter = undefined;
    } else {
      globalThis.prismaSchemaRetryAfter = Date.now() + SCHEMA_RETRY_COOLDOWN_MS;
    }
  })().finally(() => {
    globalThis.prismaSchemaPromise = undefined;
  });

  return globalThis.prismaSchemaPromise;
}

export * from '@prisma/client';
