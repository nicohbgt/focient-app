import { z } from 'zod';
import { isValidTimezone } from './timezone.js';

/**
 * FoCient Runtime Zod Validation Schemas (Client & Server Contract)
 *
 * Implements the FoCient Validation Standards:
 * 1. Guilt-Free & Empathetic Feedback: zero punitive words ("Gagal", "Salah", "Terlambat").
 * 2. Independent Time Formatting: endTime = startTime + durationMinutes (no user input for endTime).
 * 3. Tabular Figures: integer duration, numeric constraints.
 * 4. Dual-Layer Defense: client-side inline feedback + server relational integrity.
 */

// ==========================================
// Canonical Empathetic Validation Messages
// ==========================================
export const VALIDATION_MESSAGES = {
  id: {
    taskTitle: 'Beri nama tugas singkat agar fokus kerjamu lebih terarah.',
    taskDuration: 'Tentukan durasi antara 5 hingga 480 menit (contoh: 30m atau 45m).',
    taskCategory: 'Pilih satu pilar kategori agar pembagian fokusmu tercatat rapi.',
    taskStartTime: 'Format jam mulai belum pas. Pilih slot waktu yang tersedia.',
    taskStartTimeSameDay: 'Format jam mulai belum pas. Pilih slot waktu dalam hari yang sama.',
    taskTop3Quota:
      '3 tugas fokus utama sudah penuh. Selesaikan salah satunya terlebih dahulu atau alihkan prioritas.',
    workHoursLimit: 'Tentukan batasan jam kerja harian yang realistis antara 1 hingga 16 jam.',
    workHoursFormat: 'Format waktu belum pas. Gunakan format 24 jam HH:mm (contoh: 09:00).',
    workHoursRange: 'Rentang jam kerja belum sesuai. Pastikan jam selesai setelah jam mulai.',
    selectedCategoriesMin: 'Pilih minimal satu kategori kerja untuk memulai rencana pertamamu.',
    selectedCategoriesMax: 'Maksimal 5 kategori kerja untuk menjaga kesederhanaan fokus awal.',
    confirmedStartTimePast: 'Slot waktu ini sudah terlewat. Pilih jam saat ini atau slot berikutnya.',
    emailInvalid: 'Format email belum pas. Masukkan alamat email yang aktif.',
    passwordMin: 'Kata sandi minimal 8 karakter untuk keamanan fokusmu.',
    nameMin: 'Nama minimal 2 karakter.',
  },
  en: {
    taskTitle: 'Give your task a short title to guide your focus.',
    taskDuration: 'Set a duration between 5 and 480 minutes (e.g., 30m or 45m).',
    taskCategory: 'Select a category pillar to keep your focus organized.',
    taskStartTime: 'Start time format is not quite right. Select an available time slot.',
    taskStartTimeSameDay: 'Start time should be within the same day as the task.',
    taskTop3Quota:
      'The 3 main focus tasks are full. Complete one first or switch priority.',
    workHoursLimit: 'Set a realistic daily work hour limit between 1 and 16 hours.',
    workHoursFormat: 'Time format is not aligned. Use 24-hour HH:mm (e.g., 09:00).',
    workHoursRange: 'Work hour range is not aligned. Make sure end time is after start time.',
    selectedCategoriesMin: 'Select at least one work category to start your first plan.',
    selectedCategoriesMax: 'Up to 5 work categories to keep initial focus simple.',
    confirmedStartTimePast: 'This time slot has already passed. Choose the current time or the next available slot.',
    emailInvalid: 'Email format is not aligned. Please enter an active email.',
    passwordMin: 'Password should be at least 8 characters.',
    nameMin: 'Name should be at least 2 characters.',
  },
} as const;

// Default to Indonesian
const MSG = VALIDATION_MESSAGES.id;

// ==========================================
// Auth Schemas
// ==========================================
export const RegisterSchema = z.object({
  email: z.string().email(MSG.emailInvalid),
  password: z.string().min(8, MSG.passwordMin),
  name: z.string().min(2, MSG.nameMin),
  timezone: z.string().optional().default('Asia/Jakarta'),
  dailyCapacityMinutes: z.number().int().positive().optional().default(480),
});

export const LoginSchema = z.object({
  email: z.string().email(MSG.emailInvalid),
  password: z.string().min(1, 'Kata sandi wajib diisi'),
});

export const SendOtpSchema = z.object({
  email: z.string().email(MSG.emailInvalid),
  name: z.string().min(2, MSG.nameMin).optional(),
});

export const VerifyOtpSchema = z.object({
  email: z.string().email(MSG.emailInvalid),
  code: z.string().length(6, 'Kode OTP harus 6 digit angka'),
  name: z.string().min(2, MSG.nameMin),
  password: z.string().min(8, MSG.passwordMin),
});

export const ForgotPasswordSchema = z.object({
  email: z.string().email(MSG.emailInvalid),
});

export const VerifyResetOtpSchema = z.object({
  email: z.string().email(MSG.emailInvalid),
  code: z.string().length(6, 'Kode OTP harus 6 digit angka'),
});

export const ResetPasswordSchema = z.object({
  email: z.string().email(MSG.emailInvalid),
  code: z.string().length(6, 'Kode OTP harus 6 digit angka'),
  newPassword: z.string().min(8, MSG.passwordMin),
});

export const RefreshTokenSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token diperlukan'),
});

export const RevokeSessionSchema = z.object({
  refreshToken: z.string().optional(),
});

const HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const AdaptiveRescheduleModeEnum = z.enum(['ask_confirmation', 'auto_shift_non_top3']);

export const UpdateProfileSchema = z
  .object({
    name: z.string().trim().min(2, MSG.nameMin).max(80).optional(),
    username: z.string().trim().min(2, MSG.nameMin).max(64).optional(),
    roleArchetype: z.string().trim().max(64).optional(),
    occupancy: z.string().trim().max(64).optional(),
    timezone: z
      .string()
      .trim()
      .refine((tz) => isValidTimezone(tz), {
        message: 'Zona waktu IANA tidak valid.',
      })
      .optional(),
    startWorkTime: z.string().regex(HHMM_REGEX, MSG.workHoursFormat).optional(),
    endWorkTime: z.string().regex(HHMM_REGEX, MSG.workHoursFormat).optional(),
    dailyCapacityMinutes: z.coerce.number().int().min(60).max(480).optional(),
    restTimeMinutesPerTask: z.coerce.number().int().min(0).max(60).optional(),
    restTimePerTask: z.coerce.number().int().min(0).max(60).optional(),
    energyRhythm: z.enum(['Early Bird', 'Steady Pacer', 'Night Owl']).optional(),
    workingRhythm: z.enum(['Early Bird', 'Steady Pacer', 'Night Owl']).optional(),
    schedulingStyle: z.enum(['Structured', 'Flexible']).optional(),
    adaptiveRescheduleMode: AdaptiveRescheduleModeEnum.optional(),
    weekStartDay: z.enum(['monday', 'sunday']).optional(),
  })
  .strict();

// ==========================================
// Task Schemas
// ==========================================
export const TaskPriorityEnum = z.enum(['TOP_3', 'REGULAR', 'NORMAL', 'LOW']);
export const StrictTaskPriorityEnum = z.enum(['TOP_3', 'REGULAR']);
export const TaskStatusEnum = z.enum(['TODO', 'IN_PROGRESS', 'NEEDS_ADJUSTMENT', 'COMPLETED']);

/**
 * FoCient Behavior & Psychological Dimension Enums
 * Sourced from User Research Insight (CoTech / Nico Wiranata) & PRD
 * - MotivationType: Identity-driven, Achievement-driven, Discipline-driven, Social-driven
 * - EnergyLevel: Mood & Energy as execution determinants (Low, Medium, High)
 */
export const MotivationTypeEnum = z.enum([
  'IDENTITY_DRIVEN',
  'ACHIEVEMENT_DRIVEN',
  'DISCIPLINE_DRIVEN',
  'SOCIAL_DRIVEN',
]);

export const EnergyLevelEnum = z.enum(['LOW', 'MEDIUM', 'HIGH']);

export const TIME_24H_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Task Management Creation Schema
 * Follows Matrix Aturan Validasi Field:
 * - title: min 1, max 120, trimmed
 * - durationMinutes: int, 5 - 480
 * - categoryId: valid UUID
 * - startTime: optional ISO 8601
 * - priority: TOP_3 | REGULAR (default REGULAR)
 * - energyLevel: LOW | MEDIUM | HIGH (default MEDIUM)
 */
const TaskCoreSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, MSG.taskTitle)
    .max(120, MSG.taskTitle),
  notes: z.string().max(1000).nullable().optional(),
  durationMinutes: z
    .number()
    .int(MSG.taskDuration)
    .min(5, MSG.taskDuration)
    .max(480, MSG.taskDuration),
  categoryId: z
    .string()
    .uuid(MSG.taskCategory)
    .optional(),
  category: z.string().max(50).optional(),
  priority: TaskPriorityEnum.optional(),
  energyLevel: EnergyLevelEnum.optional(),
  deadline: z.string().datetime({ offset: true }).optional(),
  startTime: z
    .string()
    .datetime({ offset: true, message: MSG.taskStartTime })
    .optional(),
  scheduledStart: z
    .string()
    .datetime({ offset: true, message: MSG.taskStartTime })
    .optional(),
  swapWithTaskId: z.string().uuid().optional(),
  focusType: z.string().max(50).optional(),
  restMinutes: z.number().int().min(0).max(60).optional(),
  needRestAfter: z.boolean().optional(),
  isBacklog: z.boolean().optional(),
  categoryName: z.string().max(50).optional(),
  categoryColor: z.string().max(30).optional(),
  dateDisplay: z.string().max(60).optional(),
  startHourDisplay: z.string().max(30).optional(),
  plannedDateDisplay: z.string().max(60).optional(),
  plannedStartHourDisplay: z.string().max(30).optional(),
  plannedDurationMinutes: z.number().int().min(1).max(720).optional(),
  linkedGroupId: z.string().max(80).nullable().optional(),
  linkedGroupTitle: z.string().max(160).nullable().optional(),
  dependsOnTaskId: z.string().max(80).nullable().optional(),
  linkedOrder: z.number().int().min(1).max(100).nullable().optional(),
  isRecurring: z.boolean().optional(),
  recurrencePattern: z.enum(['daily', 'weekdays', 'weekly', 'custom']).nullable().optional(),
  recurrenceDays: z.union([z.array(z.number().int().min(0).max(6)), z.string().max(60)]).nullable().optional(),
  recurrenceExcludedDates: z
    .union([z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)), z.string().max(2048)])
    .nullable()
    .optional(),
});

export const CreateTaskSchema = TaskCoreSchema.extend({
  priority: TaskPriorityEnum.optional().default('REGULAR'),
  energyLevel: EnergyLevelEnum.optional().default('MEDIUM'),
});

/**
 * Partial task update schema strictly omits .default() on priority/energyLevel so partial PATCH
 * requests never silently demote TOP_3 tasks to REGULAR or reset energyLevel to MEDIUM.
 */
export const UpdateTaskSchema = TaskCoreSchema.partial().extend({
  status: TaskStatusEnum.optional(),
  startedAt: z.string().datetime({ offset: true }).nullable().optional(),
  completedAt: z.string().datetime({ offset: true }).nullable().optional(),
  actualDurationMinutes: z.number().int().min(1).max(1440).nullable().optional(),
  rescheduleCount: z.number().int().min(0).max(500).optional(),
  lastRescheduledAt: z.string().datetime({ offset: true }).nullable().optional(),
  swapWithTaskId: z.string().uuid().optional(),
});

export const TaskFilterSchema = z.object({
  status: TaskStatusEnum.optional(),
  priority: TaskPriorityEnum.optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD').optional(),
  isFocusTop3: z.coerce.boolean().optional(),
});

// ==========================================
// Onboarding / Setup Schemas
// ==========================================
/**
 * Onboarding / Setup Form Validation Schema
 * - workHoursLimit: number, min 1, max 16 (0.5 step)
 * - startWorkTime & endWorkTime: local 24h format "HH:mm", endWorkTime > startWorkTime
 * - selectedCategories: array of string, 1 to 5 categories
 */
export const OnboardingSetupSchema = z
  .object({
    username: z.string().min(1).optional(),
    name: z.string().min(1).optional(),
    job: z.string().optional(),
    roleArchetype: z.string().min(1).optional().default('Software Engineer'),
    workHoursLimit: z
      .number()
      .min(1, MSG.workHoursLimit)
      .max(16, MSG.workHoursLimit)
      .refine(
        (val) => Number.isInteger(val * 2),
        MSG.workHoursLimit
      )
      .default(8),
    startWorkTime: z
      .string()
      .regex(TIME_24H_REGEX, MSG.workHoursFormat),
    endWorkTime: z
      .string()
      .regex(TIME_24H_REGEX, MSG.workHoursFormat),
    selectedCategories: z
      .array(z.string().min(1))
      .min(1, MSG.selectedCategoriesMin)
      .max(5, MSG.selectedCategoriesMax),
    // Behavioral & Psychological Alignment (PRD & User Research)
    visualGoals: z.union([z.array(z.string().min(1)), z.string()]).optional(),
    motivationType: MotivationTypeEnum.optional().default('ACHIEVEMENT_DRIVEN'),
    workStyle: z.string().optional().default('Hybrid System: Structure + Flexibility'),
    timeToFirstPlanSeconds: z.number().int().positive().optional(),
    restTimeMinutesPerTask: z.number().min(0).max(30).optional().default(10),
    restTimePerTask: z.number().min(0).max(30).optional(),
    energyRhythm: z.string().optional().default('Early Bird'),
    workingRhythm: z.string().optional(),
    occupancy: z.string().optional(),
    schedulingStyle: z.string().optional(),
  })
  .refine(
    (data) => {
      const [startH, startM] = data.startWorkTime.split(':').map(Number);
      const [endH, endM] = data.endWorkTime.split(':').map(Number);
      const startMinutes = startH * 60 + startM;
      const endMinutes = endH * 60 + endM;
      return endMinutes > startMinutes;
    },
    {
      message: MSG.workHoursRange,
      path: ['endWorkTime'],
    }
  );

export const CompleteOnboardingSchema = OnboardingSetupSchema;

// ==========================================
// Category Schemas (D2: categories)
// ==========================================
export const CategoryScheduleWindowEnum = z.enum(['active_hours', 'outside_active_hours']);
export const CategoryFocusTypeEnum = z.enum(['Low', 'Medium', 'High']);

export const CreateCategorySchema = z.object({
  name: z.string().trim().min(1, 'Nama kategori wajib diisi').max(50),
  colorToken: z.string().max(20).optional().default('blue'),
  focusType: CategoryFocusTypeEnum.optional().default('Medium'),
  isDeepFocus: z.boolean().optional().default(false),
  scheduleWindow: CategoryScheduleWindowEnum.optional().default('active_hours'),
  isDefault: z.boolean().optional().default(false),
});

export const UpdateCategorySchema = z.object({
  id: z.string().trim().min(1, 'ID kategori wajib diisi'),
  name: z.string().trim().min(1, 'Nama kategori wajib diisi').max(50).optional(),
  colorToken: z.string().max(20).optional(),
  colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  focusType: CategoryFocusTypeEnum.optional(),
  isDeepFocus: z.boolean().optional(),
  scheduleWindow: CategoryScheduleWindowEnum.optional(),
  isDefault: z.boolean().optional(),
});

// ==========================================
// Task Completion & Activity Log Schema (D5)
// ==========================================
export const MarkTaskCompleteSchema = z.object({
  completedAt: z.string().datetime({ offset: true }).optional(),
  actualDurationMinutes: z.number().int().positive().optional(),
  energyLevelAtCompletion: EnergyLevelEnum.optional(),
  moodRating: z.number().int().min(1).max(5).optional(),
  reflectionNotes: z.string().max(500).optional(),
});

// ==========================================
// Generate Plan Schema (Onboarding -> Generate Plan -> Today Plan Flow)
// ==========================================
export const GeneratePlanSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD').optional(),
  visualGoals: z.array(z.string()).optional(),
  motivationType: MotivationTypeEnum.optional(),
  preferredCategories: z.array(z.string()).optional(),
  targetTaskCount: z.number().int().min(1).max(6).optional().default(3),
});

// ==========================================
// Adaptive Scheduling Confirmation Schema
// ==========================================
/**
 * Adaptive Scheduling Confirmation
 * - confirmedStartTime: ISO 8601, cannot be in the past for today's tasks
 */
export const AdaptiveScheduleConfirmSchema = z.object({
  taskId: z.string().uuid('ID tugas tidak valid'),
  confirmedStartTime: z
    .string()
    .datetime({ offset: true, message: MSG.taskStartTime })
    .refine(
      (val) => {
        const timeMs = new Date(val).getTime();
        // Allow a 1-minute grace margin for network jitter
        return timeMs >= Date.now() - 60000;
      },
      {
        message: MSG.confirmedStartTimePast,
      }
    ),
});

// ==========================================
// Top 3 Quota Validation Helper
// ==========================================
export interface Top3QuotaCheckResult {
  isValid: boolean;
  message?: string;
  activeTop3Count: number;
}

/**
 * Validates the Top 3 focus priority quota:
 * Maximum 3 active (non-completed) tasks can be prioritized as 'TOP_3'.
 */
export function checkTop3Quota(
  desiredPriority: string | undefined,
  currentTasks: Array<{ id?: string; status?: string; priority?: string }>,
  currentTaskId?: string,
  locale: 'id' | 'en' = 'id'
): Top3QuotaCheckResult {
  const isTargetingTop3 = desiredPriority === 'TOP_3';
  const activeTop3Tasks = currentTasks.filter(
    (t) =>
      t.priority === 'TOP_3' &&
      t.status !== 'COMPLETED' &&
      t.id !== currentTaskId
  );

  const activeTop3Count = activeTop3Tasks.length;

  if (isTargetingTop3 && activeTop3Count >= 3) {
    return {
      isValid: false,
      message: VALIDATION_MESSAGES[locale].taskTop3Quota,
      activeTop3Count,
    };
  }

  return {
    isValid: true,
    activeTop3Count,
  };
}

/**
 * Validates that a startTime is within the designated task calendar day.
 */
export function checkSameDayStartTime(
  startTimeIso: string,
  targetDateYmd?: string,
  locale: 'id' | 'en' = 'id'
): { isValid: boolean; message?: string } {
  try {
    const startDate = new Date(startTimeIso);
    if (isNaN(startDate.getTime())) {
      return { isValid: false, message: VALIDATION_MESSAGES[locale].taskStartTime };
    }
    if (targetDateYmd) {
      const year = startDate.getUTCFullYear();
      const month = String(startDate.getUTCMonth() + 1).padStart(2, '0');
      const day = String(startDate.getUTCDate()).padStart(2, '0');
      const startYmd = `${year}-${month}-${day}`;
      if (startYmd !== targetDateYmd) {
        return { isValid: false, message: VALIDATION_MESSAGES[locale].taskStartTimeSameDay };
      }
    }
    return { isValid: true };
  } catch {
    return { isValid: false, message: VALIDATION_MESSAGES[locale].taskStartTime };
  }
}

// ==========================================
// Ripple Reschedule Schemas
// ==========================================
export const RippleRescheduleSchema = z.object({
  delayedTaskId: z.string().uuid('ID tugas tidak valid'),
  actualDurationMinutes: z.number().int().positive(),
  delayMinutes: z.number().int().positive(),
  reason: z.string().max(255).optional(),
});

// ==========================================
// Auto-Schedule Request Schema
// ==========================================
export const AutoScheduleRequestSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD'),
  preserveLocked: z.boolean().optional().default(true),
  preferredBufferMinutes: z.number().int().min(0).max(60).optional().default(10),
});

// ==========================================
// Apply Reschedule Schemas (Proses 3.0 & D6)
// ==========================================
export const ApplyRescheduleSchema = z.object({
  taskId: z.string().uuid('ID tugas tidak valid'),
  suggestedStartTime: z.string().datetime({ offset: true }),
  reasonMessage: z.string().max(255).optional(),
});

export const BatchApplyRescheduleSchema = z.object({
  shifts: z.array(ApplyRescheduleSchema).min(1, 'Minimal satu pergeseran jadwal diperlukan'),
});

// ==========================================
// Device Token & Notification Schemas
// ==========================================
export const DevicePlatformSchema = z.enum(['ANDROID', 'IOS', 'WEB']);

export const RegisterDeviceTokenSchema = z.object({
  token: z.string().min(10, 'Device token minimal 10 karakter'),
  platform: DevicePlatformSchema.optional().default('ANDROID'),
  deviceInfo: z.string().max(255).optional(),
});

export const UnregisterDeviceTokenSchema = z.object({
  token: z.string().min(10, 'Device token minimal 10 karakter'),
});

export const UpdateNotificationPreferencesSchema = z.object({
  focusReminders: z.boolean().optional(),
  capacityAlerts: z.boolean().optional(),
  rippleSuggestions: z.boolean().optional(),
  dailySummary: z.boolean().optional(),
  emailNotifications: z.boolean().optional(),
  pushNotifications: z.boolean().optional(),
  quietHourEnabled: z.boolean().optional(),
  quietHoursStart: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Format jam harus HH:mm').nullable().optional(),
  quietHoursEnd: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Format jam harus HH:mm').nullable().optional(),
});

export const SendTestPushNotificationSchema = z.object({
  title: z.string().min(1, 'Judul notifikasi tidak boleh kosong'),
  body: z.string().min(1, 'Pesan notifikasi tidak boleh kosong'),
  type: z.enum(['FOCUS_REMINDER', 'CAPACITY_WARNING', 'RIPPLE_SUGGESTION', 'DAILY_SUMMARY']).optional().default('FOCUS_REMINDER'),
});

