import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { prisma, ensureDatabaseSchema } from '@focient/database';

const LEGACY_SALT = process.env.AUTH_SALT || 'focient_secure_salt_2026';
const PBKDF2_ITERATIONS = 210000;
const PBKDF2_KEYLEN = 64;
const PBKDF2_DIGEST = 'sha512';
const TOKEN_EXPIRY_DAYS = 30;
const COOKIE_SENTINEL_TOKEN = 'httpOnly_cookie_session';

function isLocalFallbackEnabled(): boolean {
  // Never persist credentials or sessions to local JSON files on disk in production when DB is configured
  if (process.env.NODE_ENV === 'production' && Boolean(process.env.DATABASE_URL)) {
    return false;
  }
  return true;
}

let lastDbCheckTime = 0;

export function isDbAvailable(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

export function handleDbError(err: unknown) {
  lastDbCheckTime = Date.now();
  console.warn('Database operation warning/error:', err);
}

/**
 * Ensures Prisma queries execute within reasonable timeout (default 10000ms).
 * Designed for serverless connection poolers to prevent stalls while avoiding
 * premature timeouts during Supabase cold starts.
 */
export async function withDbTimeout<T>(promise: Promise<T>, timeoutMs = 10000): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('DATABASE_CONNECTION_TIMEOUT'));
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Runs a database operation safely with a resilient timeout (default 10000ms) and fallback.
 */
export async function safePrismaQuery<T>(
  queryFn: () => Promise<T>,
  fallbackFn?: () => T | Promise<T>,
  timeoutMs = 10000
): Promise<T | null> {
  if (!isDbAvailable()) {
    return fallbackFn ? await fallbackFn() : null;
  }
  try {
    await ensureDatabaseSchema();
    return await withDbTimeout(queryFn(), timeoutMs);
  } catch (err) {
    handleDbError(err);
    return fallbackFn ? await fallbackFn() : null;
  }
}

function findRepoRoot(): string {
  let dir = process.cwd();
  for (let i = 0; i < 5; i++) {
    const pkgPath = path.join(dir, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        if (pkg.workspaces) return dir;
      } catch (err) {
        console.warn('[auth-server] Ignoring invalid package.json while locating repo root:', err);
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

function getDbFilePaths(): string[] {
  const root = findRepoRoot();
  const paths = new Set<string>();
  paths.add(path.join(root, '.focient_local_auth_db.json'));
  paths.add(path.join(root, 'apps', 'web', '.focient_local_auth_db.json'));
  paths.add(path.join(process.cwd(), '.focient_local_auth_db.json'));
  return Array.from(paths);
}

function getPrimaryDbPath(): string {
  const root = findRepoRoot();
  return path.join(root, '.focient_local_auth_db.json');
}

export interface LocalUserRecord {
  id: string;
  email: string;
  name: string;
  username: string;
  passwordHash: string;
  roleArchetype: string;
  occupancy: string;
  workingRhythm: string;
  schedulingStyle: string;
  workHourStart: string;
  workHourEnd: string;
  startWorkTime: string;
  endWorkTime: string;
  dailyCapacityMinutes: number;
  restTimePerTask: number;
  quietHourStart?: string;
  quietHourEnd?: string;
  quietHourEnabled?: boolean;
  focusReminders?: boolean;
  pushNotifications?: boolean;
  weekStartDay?: string;
  timezone?: string;
  adaptiveRescheduleMode?: 'ask_confirmation' | 'auto_shift_non_top3' | string;
  isOnboardingCompleted: boolean;
  avatarUrl?: string;
  provider?: string;
  createdAt: string;
}

export interface LocalSessionRecord {
  tokenHash: string;
  userId: string;
  expiresAt: string;
  revokedAt?: string | null;
}

export type CategoryScheduleWindowValue = 'active_hours' | 'outside_active_hours';

export interface LocalCategoryRecord {
  id: string;
  userId: string;
  name: string;
  colorHex: string;
  focusType: string;
  isDeepFocus?: boolean;
  scheduleWindow?: CategoryScheduleWindowValue;
  isDefault: boolean;
  createdAt: string;
}

export interface LocalTaskRecord {
  id: string;
  userId: string;
  title: string;
  durationMinutes: number;
  priority: string;
  energyLevel: string;
  status: string;
  categoryName: string;
  categoryColor: string;
  focusType: string;
  restMinutes: number;
  dateDisplay: string;
  startHourDisplay: string;
  needRestAfter: boolean;
  isBacklog: boolean;
  isRecurring?: boolean;
  recurrencePattern?: string | null;
  recurrenceDays?: number[] | string | null;
  recurrenceExcludedDates?: string[] | string | null;
  completedAt?: string | null;
  createdAt: string;
}

export interface LocalNotificationRecord {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

export interface LocalDbSchema {
  users: LocalUserRecord[];
  sessions: LocalSessionRecord[];
  tasks: LocalTaskRecord[];
  categories: LocalCategoryRecord[];
  notifications: LocalNotificationRecord[];
}

/**
 * File-backed persistent fallback database for local dev / offline resilience
 */
export function readLocalDb(): LocalDbSchema {
  const candidates = getDbFilePaths();
  const userMap = new Map<string, LocalUserRecord>();
  const sessionMap = new Map<string, LocalSessionRecord>();
  let tasks: LocalTaskRecord[] = [];
  let categories: LocalCategoryRecord[] = [];
  let notifications: LocalNotificationRecord[] = [];

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const data = fs.readFileSync(candidate, 'utf-8');
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed.users)) {
          for (const u of parsed.users) {
            if (u && u.email && !userMap.has(u.email.toLowerCase())) {
              userMap.set(u.email.toLowerCase(), u);
            }
          }
        }
        if (Array.isArray(parsed.sessions)) {
          for (const s of parsed.sessions) {
            if (s && s.tokenHash && !sessionMap.has(s.tokenHash)) {
              sessionMap.set(s.tokenHash, s);
            }
          }
        }
        if (Array.isArray(parsed.tasks) && parsed.tasks.length > tasks.length) {
          tasks = parsed.tasks;
        }
        if (Array.isArray(parsed.categories) && parsed.categories.length > categories.length) {
          categories = parsed.categories;
        }
        if (Array.isArray(parsed.notifications) && parsed.notifications.length > notifications.length) {
          notifications = parsed.notifications;
        }
      }
    } catch {
      // ignore
    }
  }

  return {
    users: Array.from(userMap.values()),
    sessions: Array.from(sessionMap.values()),
    tasks,
    categories,
    notifications,
  };
}

export function writeLocalDb(db: LocalDbSchema): void {
  if (!isLocalFallbackEnabled()) return;
  const content = JSON.stringify(db, null, 2);
  const targets = getDbFilePaths();
  for (const target of targets) {
    try {
      const parentDir = path.dirname(target);
      if (fs.existsSync(parentDir)) {
        fs.writeFileSync(target, content, 'utf-8');
      }
    } catch (err) {
      console.warn(`Failed to write local DB file at ${target}:`, err);
    }
  }
}

export function saveUserToLocalDb(user: LocalUserRecord): void {
  const db = readLocalDb();
  const existingIdx = db.users.findIndex((u) => u.email.toLowerCase() === user.email.toLowerCase() || u.id === user.id);
  if (existingIdx >= 0) {
    db.users[existingIdx] = { ...db.users[existingIdx], ...user };
  } else {
    db.users.push(user);
  }
  writeLocalDb(db);
}

export function findLocalUserByEmail(email: string): LocalUserRecord | null {
  const db = readLocalDb();
  return db.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase()) || null;
}

export function findLocalUserById(id: string): LocalUserRecord | null {
  const db = readLocalDb();
  return db.users.find((u) => u.id === id) || null;
}

export function deleteLocalUserByEmail(email: string): boolean {
  const db = readLocalDb();
  const cleanEmail = email.trim().toLowerCase();
  const targetUser = db.users.find((u) => u.email.toLowerCase() === cleanEmail);
  if (!targetUser) return false;

  db.users = db.users.filter((u) => u.email.toLowerCase() !== cleanEmail);
  db.sessions = db.sessions.filter((s) => s.userId !== targetUser.id);
  db.tasks = db.tasks.filter((t) => t.userId !== targetUser.id);
  db.categories = db.categories.filter((c) => c.userId !== targetUser.id);
  db.notifications = db.notifications.filter((n) => n.userId !== targetUser.id);
  writeLocalDb(db);
  return true;
}

export function resetLocalDb(clearAll = false): void {
  if (clearAll) {
    writeLocalDb({ users: [], sessions: [], tasks: [], categories: [], notifications: [] });
    return;
  }
  // Soft reset: preserves real non-test registered user accounts
  const db = readLocalDb();
  db.users = db.users.filter((u) => !u.email.includes('test') && !u.email.includes('example') && !u.email.includes('reset.test'));
  db.sessions = [];
  writeLocalDb(db);
}

export function updateLocalUserPassword(email: string, newPasswordHash: string): boolean {
  const db = readLocalDb();
  const cleanEmail = email.trim().toLowerCase();
  const user = db.users.find((u) => u.email.toLowerCase() === cleanEmail);
  if (user) {
    user.passwordHash = newPasswordHash;
    // Revoke previous sessions on password change
    db.sessions = db.sessions.filter((s) => s.userId !== user.id);
    writeLocalDb(db);
    return true;
  }
  return false;
}

export async function updateUserPasswordInAllStores(email: string, newPassword: string): Promise<boolean> {
  const cleanEmail = email.trim().toLowerCase();
  const newPasswordHash = hashPassword(newPassword);

  // 1. Update in local file DB
  const localUpdated = updateLocalUserPassword(cleanEmail, newPasswordHash);

  // 2. Update in Prisma PostgreSQL (if available)
  let prismaUpdated = false;
  if (isDbAvailable()) {
    try {
      await ensureDatabaseSchema();
      const existing = await withDbTimeout(
        prisma.user.findUnique({ where: { email: cleanEmail } }),
        10000
      );
      if (existing) {
        const updated = await withDbTimeout(
          prisma.user.update({
            where: { email: cleanEmail },
            data: { passwordHash: newPasswordHash },
          }),
          10000
        );
        if (updated) {
          prismaUpdated = true;
          await prisma.session
            .deleteMany({
              where: { userId: updated.id },
            })
            .catch((sessionErr) => {
              console.warn('[auth-server] Failed to revoke sessions after password update:', sessionErr);
            });
        }
      }
    } catch (err) {
      handleDbError(err);
      // PostgreSQL is offline or user not found in Prisma
    }
  }

  return localUpdated || prismaUpdated;
}

export function saveTaskToLocalDb(task: LocalTaskRecord): void {
  const db = readLocalDb();
  const existingIdx = db.tasks.findIndex((t) => t.id === task.id && t.userId === task.userId);
  if (existingIdx >= 0) {
    db.tasks[existingIdx] = { ...db.tasks[existingIdx], ...task };
  } else {
    db.tasks.unshift(task);
  }
  writeLocalDb(db);
}

export function getTasksFromLocalDb(userId: string): LocalTaskRecord[] {
  const db = readLocalDb();
  return db.tasks.filter((t) => t.userId === userId);
}

export function updateTaskInLocalDb(userId: string, taskId: string, patch: Partial<LocalTaskRecord>): boolean {
  const db = readLocalDb();
  const targetIdx = db.tasks.findIndex((t) => t.id === taskId && t.userId === userId);
  if (targetIdx >= 0) {
    db.tasks[targetIdx] = { ...db.tasks[targetIdx], ...patch };
    writeLocalDb(db);
    return true;
  }
  return false;
}

export function deleteTaskFromLocalDb(userId: string, taskId: string): boolean {
  const db = readLocalDb();
  const initialLen = db.tasks.length;
  db.tasks = db.tasks.filter((t) => !(t.id === taskId && t.userId === userId));
  if (db.tasks.length !== initialLen) {
    writeLocalDb(db);
    return true;
  }
  return false;
}

export function resolveCategoryFocusTypeByName(name?: string): string {
  if (!name) return 'Medium';
  const clean = name.trim().toLowerCase();

  if (
    clean.includes('admin') ||
    clean.includes('pribadi') ||
    clean.includes('personal') ||
    clean.includes('keuangan') ||
    clean.includes('finance') ||
    clean.includes('ops') ||
    clean.includes('operasional') ||
    clean.includes('campus') ||
    clean.includes('organisasi') ||
    clean.includes('recovery') ||
    clean.includes('errand') ||
    clean.includes('rutin') ||
    clean.includes('routine') ||
    clean.includes('santai') ||
    clean.includes('istirahat') ||
    clean.includes('break')
  ) {
    return 'Low';
  }

  if (
    clean.includes('fokus') ||
    clean.includes('focus') ||
    clean.includes('deep') ||
    clean.includes('core') ||
    clean.includes('strateg') ||
    clean.includes('proyek') ||
    clean.includes('project') ||
    clean.includes('belajar') ||
    clean.includes('study') ||
    clean.includes('tugas') ||
    clean.includes('assignment') ||
    clean.includes('produk') ||
    clean.includes('product') ||
    clean.includes('research') ||
    clean.includes('riset')
  ) {
    return 'High';
  }

  return 'Medium';
}

export function resolveCategoryScheduleWindowByName(name?: string): CategoryScheduleWindowValue {
  if (!name) return 'active_hours';
  const clean = name.trim().toLowerCase();
  if (
    clean.includes('pribadi') ||
    clean.includes('personal') ||
    clean.includes('recovery') ||
    clean.includes('errand') ||
    clean.includes('istirahat') ||
    clean.includes('santai') ||
    clean.includes('keluarga') ||
    clean.includes('family') ||
    clean.includes('hobi') ||
    clean.includes('hobby') ||
    clean.includes('olahraga') ||
    clean.includes('sport') ||
    clean.includes('fitness') ||
    clean.includes('gym') ||
    clean.includes('belanja') ||
    clean.includes('shopping') ||
    clean.includes('rumah') ||
    clean.includes('home')
  ) {
    return 'outside_active_hours';
  }
  return 'active_hours';
}

export function saveCategoriesToLocalDb(
  userId: string,
  categories: Array<{
    id?: string;
    name: string;
    colorHex?: string;
    colorToken?: string;
    focusType?: string;
    isDeepFocus?: boolean;
    scheduleWindow?: CategoryScheduleWindowValue;
    isDefault?: boolean;
  }>
): void {
  const db = readLocalDb();
  const now = new Date().toISOString();
  for (const cat of categories) {
    const existingIdx = db.categories.findIndex(
      (c) => c.userId === userId && c.name.toLowerCase() === cat.name.toLowerCase()
    );
    const resolvedFocus = cat.isDefault
      ? resolveCategoryFocusTypeByName(cat.name)
      : cat.focusType || resolveCategoryFocusTypeByName(cat.name);
    const resolvedDeepFocus =
      typeof cat.isDeepFocus === 'boolean' ? cat.isDeepFocus : resolvedFocus === 'High';
    const resolvedWindow: CategoryScheduleWindowValue =
      cat.scheduleWindow === 'outside_active_hours' || cat.scheduleWindow === 'active_hours'
        ? cat.scheduleWindow
        : resolveCategoryScheduleWindowByName(cat.name);

    const catRecord: LocalCategoryRecord = {
      id: cat.id || `cat_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      userId,
      name: cat.name,
      colorHex: cat.colorHex || cat.colorToken || '#0284C7',
      focusType: resolvedFocus,
      isDeepFocus: resolvedDeepFocus,
      scheduleWindow: resolvedWindow,
      isDefault: cat.isDefault !== undefined ? cat.isDefault : true,
      createdAt: now,
    };
    if (existingIdx >= 0) {
      db.categories[existingIdx] = { ...db.categories[existingIdx], ...catRecord };
    } else {
      db.categories.push(catRecord);
    }
  }
  writeLocalDb(db);
}

export function updateCategoryInLocalDb(
  userId: string,
  categoryId: string,
  patch: Partial<Pick<LocalCategoryRecord, 'name' | 'colorHex' | 'focusType' | 'isDeepFocus' | 'scheduleWindow'>>
): boolean {
  const db = readLocalDb();
  const idx = db.categories.findIndex(
    (c) => c.userId === userId && (c.id === categoryId || c.name.toLowerCase() === categoryId.toLowerCase())
  );
  if (idx >= 0) {
    db.categories[idx] = { ...db.categories[idx], ...patch };
    writeLocalDb(db);
    return true;
  }
  return false;
}

export function deleteUserFromLocalDb(userId: string, email?: string | null): boolean {
  const db = readLocalDb();
  const cleanEmail = email ? email.trim().toLowerCase() : '';
  const targetUserIds = new Set<string>([userId]);
  for (const u of db.users) {
    if (u.id === userId || (cleanEmail && u.email.toLowerCase() === cleanEmail)) {
      targetUserIds.add(u.id);
    }
  }
  const prevUsersLen = db.users.length;
  db.users = db.users.filter((u) => !targetUserIds.has(u.id));
  db.sessions = db.sessions.filter((s) => !targetUserIds.has(s.userId));
  db.categories = db.categories.filter((c) => !targetUserIds.has(c.userId));
  db.tasks = db.tasks.filter((t) => !targetUserIds.has(t.userId));
  if (Array.isArray(db.notifications)) {
    db.notifications = db.notifications.filter((n) => !targetUserIds.has(n.userId));
  }
  writeLocalDb(db);
  return db.users.length < prevUsersLen;
}

export function getCategoriesFromLocalDb(userId: string): LocalCategoryRecord[] {
  const db = readLocalDb();
  return db.categories.filter((c) => c.userId === userId);
}

export function deleteCategoryFromLocalDb(userId: string, categoryIdOrName: string): boolean {
  const db = readLocalDb();
  const initialLen = db.categories.length;
  db.categories = db.categories.filter(
    (c) => !(c.userId === userId && (c.id === categoryIdOrName || c.name === categoryIdOrName))
  );
  if (db.categories.length !== initialLen) {
    writeLocalDb(db);
    return true;
  }
  return false;
}

export function saveSessionToLocalDb(session: LocalSessionRecord): void {
  const db = readLocalDb();
  const existingIdx = db.sessions.findIndex((s) => s.tokenHash === session.tokenHash);
  if (existingIdx >= 0) {
    db.sessions[existingIdx] = session;
  } else {
    db.sessions.push(session);
  }
  writeLocalDb(db);
}

export function findLocalSessionByTokenHash(tokenHash: string): LocalSessionRecord | null {
  const db = readLocalDb();
  return db.sessions.find((s) => s.tokenHash === tokenHash) || null;
}

/**
 * Per-User Randomly Salted PBKDF2-HMAC-SHA512 Password Hashing (OWASP 210,000 iterations)
 * Format: pbkdf2_sha512$<iterations>$<32-hex-salt>$<128-hex-derived-key>
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto
    .pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, PBKDF2_KEYLEN, PBKDF2_DIGEST)
    .toString('hex');
  return `pbkdf2_sha512$${PBKDF2_ITERATIONS}$${salt}$${derived}`;
}

/**
 * Returns true if a stored password hash uses an older legacy format that should be transparently upgraded on login.
 */
export function needsPasswordRehash(hash: string): boolean {
  return Boolean(hash) && !hash.startsWith(`pbkdf2_sha512$${PBKDF2_ITERATIONS}$`) && !hash.startsWith('$2');
}

/**
 * Verify Password against Hash (supports OWASP salted PBKDF2, bcrypt, and legacy PBKDF2; zero demo bypasses)
 */
export function verifyPassword(password: string, hash: string): boolean {
  if (!password || !hash) return false;
  if (hash === 'GOOGLE_OAUTH_ACCOUNT') return false;

  // 1. Modern per-user salted PBKDF2-SHA512 format: pbkdf2_sha512$<iter>$<salt>$<key>
  if (hash.startsWith('pbkdf2_sha512$')) {
    const parts = hash.split('$');
    if (parts.length !== 4) return false;
    const iterations = Number(parts[1]);
    const salt = parts[2];
    const storedHex = parts[3];
    if (!Number.isFinite(iterations) || iterations < 10000 || !salt || !storedHex) return false;
    try {
      const derived = crypto
        .pbkdf2Sync(password, salt, iterations, PBKDF2_KEYLEN, PBKDF2_DIGEST)
        .toString('hex');
      if (derived.length === storedHex.length) {
        return crypto.timingSafeEqual(Buffer.from(derived, 'utf8'), Buffer.from(storedHex, 'utf8'));
      }
    } catch {
      return false;
    }
    return false;
  }

  // 2. Check if hash is bcrypt (from @focient/server)
  if (hash.startsWith('$2a$') || hash.startsWith('$2b$') || hash.startsWith('$2y$')) {
    try {
      const bcrypt = require('bcryptjs');
      return bcrypt.compareSync(password, hash);
    } catch {
      return false;
    }
  }

  // 3. Backward-compatible verification for legacy 128-hex static-salt PBKDF2 accounts
  if (/^[0-9a-f]{128}$/i.test(hash)) {
    try {
      const legacyComputed = crypto
        .pbkdf2Sync(password, LEGACY_SALT, 10000, 64, 'sha512')
        .toString('hex');
      if (legacyComputed.length === hash.length) {
        return crypto.timingSafeEqual(Buffer.from(legacyComputed, 'utf8'), Buffer.from(hash, 'utf8'));
      }
    } catch {
      return false;
    }
  }

  return false;
}

/**
 * Generate Cryptographically Secure Random Token
 */
export function generateToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Hash session token for secure database storage
 */
export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Create a new user session in PostgreSQL with file-backed resilience
 */
export async function createSession(userId: string, userAgent = 'Web Browser', ipAddress = '127.0.0.1') {
  const token = generateToken();
  const tokenHash = hashToken(token);
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + TOKEN_EXPIRY_DAYS);

  // Persist hashed session locally only when local fallback is enabled (never store plaintext token)
  if (isLocalFallbackEnabled()) {
    saveSessionToLocalDb({
      tokenHash,
      userId,
      expiresAt: expiresAt.toISOString(),
      revokedAt: null,
    });
  }

  if (isDbAvailable()) {
    try {
      await ensureDatabaseSchema();
      await withDbTimeout(
        prisma.session.create({
          data: {
            userId,
            tokenHash,
            userAgent,
            ipAddress,
            expiresAt,
          },
        }),
        10000
      );
    } catch (error) {
      handleDbError(error);
      if (process.env.NODE_ENV === 'production' && !isLocalFallbackEnabled()) {
        throw new Error('Gagal menyimpan sesi autentikasi ke database.');
      }
      // Expected when PostgreSQL is offline in local dev mode
      console.warn('Prisma session creation skipped (database might be offline):', error);
    }
  }

  return { token, expiresAt };
}

/**
 * Verify Session Token against database or local persistent DB
 */
export async function verifySession(token: string) {
  if (!token) return { valid: false, user: null };

  const tokenHash = hashToken(token);

  // 1. Try PostgreSQL if available
  if (isDbAvailable()) {
    try {
      await ensureDatabaseSchema();
      const session = await withDbTimeout(
        prisma.session.findUnique({
          where: { tokenHash },
          include: { user: true },
        }),
        10000
      );

      if (session) {
        if (session.revokedAt) return { valid: false, user: null, message: 'Sesi telah dicabut' };
        if (new Date() > session.expiresAt) return { valid: false, user: null, message: 'Sesi telah kedaluwarsa' };

        return {
          valid: true,
          user: {
            id: session.user.id,
            name: session.user.name,
            email: session.user.email,
            avatarUrl: session.user.avatarUrl || '',
            provider: session.user.provider || 'credentials',
            roleArchetype: session.user.roleArchetype || '',
            occupancy: session.user.occupancy || session.user.roleArchetype || '',
            workingRhythm: session.user.workingRhythm || '',
            schedulingStyle: session.user.schedulingStyle || '',
            dailyCapacityMinutes: session.user.dailyCapacityMinutes,
            workHourStart: session.user.workHourStart,
            workHourEnd: session.user.workHourEnd,
            startWorkTime: session.user.startWorkTime || session.user.workHourStart,
            endWorkTime: session.user.endWorkTime || session.user.workHourEnd,
            restTimePerTask: session.user.restTimePerTask ?? 10,
            weekStartDay: session.user.weekStartDay || 'monday',
            isOnboardingCompleted: session.user.isOnboardingCompleted,
          },
        };
      }
    } catch (err) {
      handleDbError(err);
      // PostgreSQL is unreachable; fall through to local storage
    }
  }

  // 2. Check local persistent store
  const localSession = findLocalSessionByTokenHash(tokenHash);
  if (localSession) {
    if (localSession.revokedAt) return { valid: false, user: null, message: 'Sesi telah dicabut' };
    if (new Date() > new Date(localSession.expiresAt)) return { valid: false, user: null, message: 'Sesi telah kedaluwarsa' };

    const localUser = findLocalUserById(localSession.userId);
    if (localUser) {
      return {
        valid: true,
        user: {
          id: localUser.id,
          name: localUser.name,
          email: localUser.email,
          avatarUrl: localUser.avatarUrl || '',
          provider: localUser.provider || 'credentials',
          roleArchetype: localUser.roleArchetype || '',
          occupancy: localUser.occupancy || localUser.roleArchetype || '',
          workingRhythm: localUser.workingRhythm || '',
          schedulingStyle: localUser.schedulingStyle || '',
          dailyCapacityMinutes: localUser.dailyCapacityMinutes,
          workHourStart: localUser.workHourStart,
          workHourEnd: localUser.workHourEnd,
          startWorkTime: localUser.startWorkTime || localUser.workHourStart,
          endWorkTime: localUser.endWorkTime || localUser.workHourEnd,
          restTimePerTask: localUser.restTimePerTask ?? 10,
          weekStartDay: localUser.weekStartDay || 'monday',
          isOnboardingCompleted: localUser.isOnboardingCompleted,
        },
      };
    }
  }

  return { valid: false, user: null, message: 'Sesi tidak ditemukan atau telah kedaluwarsa' };
}

/**
 * Revoke Session in PostgreSQL & Local Store
 */
export async function revokeSession(token: string): Promise<boolean> {
  if (!token) return false;
  const tokenHash = hashToken(token);

  const localSession = findLocalSessionByTokenHash(tokenHash);
  if (localSession) {
    localSession.revokedAt = new Date().toISOString();
    saveSessionToLocalDb(localSession);
  }

  if (isDbAvailable()) {
    try {
      await prisma.session.update({
        where: { tokenHash },
        data: { revokedAt: new Date() },
      });
      return true;
    } catch (err) {
      handleDbError(err);
      return Boolean(localSession);
    }
  }

  return Boolean(localSession);
}

/**
 * Extract token from HTTP Request headers or HttpOnly Cookie.
 * Ignores client-side non-secret sentinel values so browser requests seamlessly authenticate via HttpOnly cookie.
 */
export function extractTokenFromRequest(req: Request): string | null {
  const authHeader = req.headers.get('Authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const candidate = authHeader.substring(7).trim();
    if (
      candidate &&
      candidate !== COOKIE_SENTINEL_TOKEN &&
      candidate !== 'focient_token' &&
      !candidate.startsWith('focient_token_')
    ) {
      return candidate;
    }
  }

  const cookieHeader = req.headers.get('cookie') || '';
  const match = cookieHeader.match(/(?:^|;\s*)focient_token=([^;]+)/);
  if (match && match[1]) {
    try {
      const decoded = decodeURIComponent(match[1].trim());
      if (decoded && decoded !== COOKIE_SENTINEL_TOKEN) {
        return decoded;
      }
    } catch {
      return null;
    }
  }

  return null;
}

export function saveNotificationToLocalDb(notification: LocalNotificationRecord): void {
  const db = readLocalDb();
  // Prevent duplicate insertion if an identical title and message exists within 4 seconds for the same user
  const isDuplicate = db.notifications.some(
    (n) =>
      n.userId === notification.userId &&
      n.title === notification.title &&
      n.message === notification.message &&
      Math.abs(new Date(n.createdAt).getTime() - new Date(notification.createdAt).getTime()) < 4000
  );
  if (isDuplicate) return;

  const existingIdx = db.notifications.findIndex((n) => n.id === notification.id);
  if (existingIdx >= 0) {
    db.notifications[existingIdx] = { ...db.notifications[existingIdx], ...notification };
  } else {
    db.notifications.unshift(notification);
  }
  writeLocalDb(db);
}

export function getNotificationsFromLocalDb(userId: string): LocalNotificationRecord[] {
  const db = readLocalDb();
  return db.notifications.filter((n) => n.userId === userId);
}

export function markNotificationReadInLocalDb(userId: string, id?: string, readAll?: boolean): boolean {
  const db = readLocalDb();
  let modified = false;
  db.notifications = db.notifications.map((n) => {
    if (n.userId === userId && (readAll || n.id === id)) {
      modified = true;
      return { ...n, isRead: true };
    }
    return n;
  });
  if (modified) writeLocalDb(db);
  return modified;
}

export function deleteNotificationFromLocalDb(userId: string, id: string): boolean {
  const db = readLocalDb();
  const initial = db.notifications.length;
  db.notifications = db.notifications.filter((n) => !(n.id === id && n.userId === userId));
  if (db.notifications.length !== initial) {
    writeLocalDb(db);
    return true;
  }
  return false;
}

