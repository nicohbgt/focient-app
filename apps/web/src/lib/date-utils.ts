import { calculateWorkCapacityMinutes } from '@focient/engine';

/**
 * FoCient Real Date & Time Utilities
 * Provides dynamic current dates, calendar computations, and capacity hours.
 */

export function getTodayDate(): Date {
  return new Date();
}

export function formatCurrentDate(date: Date = new Date(), locale: 'id' | 'en' = 'en'): string {
  const options: Intl.DateTimeFormatOptions = {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  };
  return new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-US', options).format(date);
}

export function formatShortDate(date: Date = new Date(), locale: 'id' | 'en' = 'en'): string {
  const options: Intl.DateTimeFormatOptions = {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  };
  return new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-US', options).format(date);
}

export function getCurrentMonthYear(date: Date = new Date(), locale: 'id' | 'en' = 'en'): string {
  const options: Intl.DateTimeFormatOptions = {
    month: 'long',
    year: 'numeric',
  };
  return new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-US', options).format(date);
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

export function getFirstDayOfWeek(year: number, month: number): number {
  return new Date(year, month, 1).getDay();
}

const ID_MONTH_TO_EN: Record<string, string> = {
  januari: 'January',
  februari: 'February',
  maret: 'March',
  april: 'April',
  mei: 'May',
  juni: 'June',
  juli: 'July',
  agustus: 'August',
  september: 'September',
  oktober: 'October',
  november: 'November',
  desember: 'December',
};

/**
 * Normalizes any date string (ISO "YYYY-MM-DD", numeric "DD/MM/YYYY", or verbose "Monday, November 16, 2026")
 * into a standard ISO format "YYYY-MM-DD".
 */
export function normalizeToISODate(dateStr?: string | null): string {
  if (!dateStr) return '';
  const trimmed = dateStr.trim();
  if (!trimmed) return '';

  // Case 1: Already YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }

  // Case 2: DD/MM/YYYY
  const slashParts = trimmed.split('/');
  if (slashParts.length === 3 && slashParts[2].length === 4) {
    const d = slashParts[0].padStart(2, '0');
    const m = slashParts[1].padStart(2, '0');
    const y = slashParts[2];
    return `${y}-${m}-${d}`;
  }

  // Case 3: DD-MM-YYYY
  const dashParts = trimmed.split('-');
  if (dashParts.length === 3 && dashParts[0].length <= 2 && dashParts[2].length === 4) {
    const d = dashParts[0].padStart(2, '0');
    const m = dashParts[1].padStart(2, '0');
    const y = dashParts[2];
    return `${y}-${m}-${d}`;
  }

  // Case 4: Textual date, e.g. "Monday, November 16, 2026" or "Senin, 16 November 2026"
  try {
    let normalized = trimmed;
    // Strip Indonesian & English weekday names so cross-browser Date parsing works reliably in all engines (including Firefox)
    normalized = normalized.replace(/^(senin|selasa|rabu|kamis|jumat|jum'at|sabtu|minggu)[,\s]*/i, '');
    normalized = normalized.replace(/^(monday|tuesday|wednesday|thursday|friday|saturday|sunday)[,\s]*/i, '');
    for (const [idm, enm] of Object.entries(ID_MONTH_TO_EN)) {
      const reg = new RegExp(`\\b${idm}\\b`, 'gi');
      if (reg.test(normalized)) {
        normalized = normalized.replace(reg, enm);
        break;
      }
    }
    const d = new Date(normalized);
    if (!isNaN(d.getTime())) {
      const y = String(d.getFullYear());
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
  } catch (err) {
    console.warn('[date-utils] Unable to parse date string:', trimmed, err);
  }

  return trimmed;
}

/**
 * Formats any date into concise standard display "DD/MM/YYYY" (e.g. "16/11/2026")
 * preventing overly long labels and input box truncation.
 */
export function formatToDisplayDate(dateStr?: string | null): string {
  if (!dateStr) return '';
  const iso = normalizeToISODate(dateStr);
  const parts = iso.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`;
  }
  return dateStr;
}

/**
 * Calculates work capacity in minutes directly from Start Time and End Time.
 * Eliminates artificial capacity limits by giving the user full schedule control.
 */
export function calculateCapacityMinutes(startHour24?: string | null, endHour24?: string | null): number {
  return calculateWorkCapacityMinutes(startHour24, endHour24, 480);
}

export function formatMinutesToHours(minutes: number, locale: 'id' | 'en' = 'en'): string {
  const h = (minutes / 60).toFixed(minutes % 60 === 0 ? 0 : 1);
  return `${h} ${locale === 'id' ? 'Jam' : 'Hours'}`;
}

/**
 * Strictly validates a 24-hour time string in "HH:mm" format (00:00 - 23:59).
 */
export function isValidTime24(timeStr?: string | null): boolean {
  if (!timeStr) return false;
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(timeStr.trim());
}

/**
 * Normalizes direct keyboard time inputs into strict 24-hour "HH:mm" format.
 * Examples:
 * - "16:" or "16" -> "16:00"
 * - "0" or "0:" -> "00:00"
 * - "9:5" -> "09:05"
 * - "930" -> "09:30", "1430" -> "14:30"
 * Rejects out-of-range values like "68:8", "24:00", "12:75" by returning null.
 */
export function normalizeTime24Input(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Allow strictly digits and optional single colon
  if (!/^\d{1,4}(:\d{0,2})?$/.test(trimmed)) {
    return null;
  }

  let hour: number;
  let minute: number;

  if (trimmed.includes(':')) {
    const [hStr, mStr] = trimmed.split(':');
    if (!hStr) return null;
    hour = parseInt(hStr, 10);
    minute = mStr === '' ? 0 : parseInt(mStr, 10);
  } else {
    // Pure digits: "0" -> 00:00, "9" -> 09:00, "16" -> 16:00, "930" -> 09:30, "1430" -> 14:30
    if (trimmed.length <= 2) {
      hour = parseInt(trimmed, 10);
      minute = 0;
    } else if (trimmed.length === 3) {
      hour = parseInt(trimmed.slice(0, 1), 10);
      minute = parseInt(trimmed.slice(1, 3), 10);
    } else {
      hour = parseInt(trimmed.slice(0, 2), 10);
      minute = parseInt(trimmed.slice(2, 4), 10);
    }
  }

  if (isNaN(hour) || isNaN(minute)) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;

  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/**
 * Parses time string (e.g. "09:30", "14:00", "02:00 PM") to total minutes from midnight (0-1439).
 * Rejects malformed inputs like "16:", "0", or out-of-range values like "68:8".
 */
export function parseTime24ToMinutes(timeStr?: string | null): number | null {
  if (!timeStr) return null;
  const trimmed = timeStr.trim().toUpperCase();
  if (!trimmed) return null;
  try {
    const isPm = trimmed.includes('PM');
    const isAm = trimmed.includes('AM');
    const clean = trimmed.replace('AM', '').replace('PM', '').trim();
    const parts = clean.split(':');
    if (parts.length !== 2) return null;
    if (!/^\d{1,2}$/.test(parts[0].trim()) || !/^\d{1,2}$/.test(parts[1].trim())) {
      return null;
    }
    let hour = parseInt(parts[0], 10);
    const min = parseInt(parts[1], 10);
    if (isNaN(hour) || isNaN(min)) return null;
    if (min < 0 || min > 59) return null;
    if (isAm || isPm) {
      if (hour < 1 || hour > 12) return null;
      if (isPm && hour < 12) hour += 12;
      if (isAm && hour === 12) hour = 0;
    } else {
      if (hour < 0 || hour > 23) return null;
    }
    return hour * 60 + min;
  } catch {
    return null;
  }
}

/**
 * Calculates duration in hours between Quiet Hours start and end time.
 * Handles both same-day windows (e.g. 12:00 - 13:00) and overnight windows (e.g. 22:00 - 06:00).
 */
export function calculateQuietHoursDuration(startStr?: string | null, endStr?: string | null): string | null {
  if (!startStr || !endStr || startStr === '00:00' || endStr === '00:00' || startStr === endStr) return null;
  const s = parseTime24ToMinutes(startStr);
  const e = parseTime24ToMinutes(endStr);
  if (s === null || e === null) return null;

  let diffMinutes = e - s;
  if (diffMinutes < 0) {
    diffMinutes += 1440; // overnight window
  }
  if (diffMinutes === 0) return null;
  return (diffMinutes / 60).toFixed(1).replace('.0', '');
}

/**
 * Checks whether a given task time slot overlaps with configured Quiet Hours.
 * Returns true if an overlap is detected so the system can prevent tasks from being added.
 */
export function isTimeOverlappingQuietHours(
  taskStartStr: string | undefined | null,
  taskDurationMinutes: number,
  quietStartStr: string | undefined | null,
  quietEndStr: string | undefined | null,
  quietEnabled: boolean = true
): boolean {
  if (!quietEnabled) return false;
  if (!taskStartStr || !quietStartStr || !quietEndStr) return false;
  if (quietStartStr === '00:00' && quietEndStr === '00:00') return false;
  if (quietStartStr === quietEndStr) return false;

  const tStart = parseTime24ToMinutes(taskStartStr);
  const qStart = parseTime24ToMinutes(quietStartStr);
  const qEnd = parseTime24ToMinutes(quietEndStr);

  if (tStart === null || qStart === null || qEnd === null) return false;
  const duration = Math.max(1, taskDurationMinutes || 1);
  const tEnd = tStart + duration;

  // Case 1: Same day quiet hour (e.g., 12:00 - 13:00)
  if (qStart < qEnd) {
    // Task interval [tStart, tEnd] overlaps [qStart, qEnd] if tStart < qEnd AND tEnd > qStart
    // Also consider tasks that cross midnight
    if (tEnd <= 1440) {
      return tStart < qEnd && tEnd > qStart;
    } else {
      // Task spans midnight: [tStart, 1440) and [0, tEnd - 1440)
      const part1Overlap = tStart < qEnd && 1440 > qStart;
      const part2Overlap = 0 < qEnd && (tEnd - 1440) > qStart;
      return part1Overlap || part2Overlap;
    }
  }

  // Case 2: Overnight quiet hour (e.g., 22:00 - 06:00)
  // Quiet window is [qStart, 1440) UNION [0, qEnd)
  if (qStart > qEnd) {
    // Check if task overlaps [qStart, 1440)
    const overlapsEvening = tStart < 1440 && tEnd > qStart;
    // Check if task overlaps [0, qEnd)
    const overlapsMorning = tStart < qEnd && tEnd > 0;
    return overlapsEvening || overlapsMorning;
  }

  return false;
}


export const DAYS_OF_WEEK_KEYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export type DayOfWeekKey = (typeof DAYS_OF_WEEK_KEYS)[number];

/**
 * Returns zero-indexed day of week where 0 = Monday, ..., 6 = Sunday.
 * Correctly parses ISO strings (YYYY-MM-DD), localized date strings, or falls back to today.
 */
export function getDayOfWeekIndex(dateStr?: string | null): number {
  if (!dateStr) {
    const today = new Date().getDay();
    return today === 0 ? 6 : today - 1;
  }
  const lower = dateStr.toLowerCase().trim();
  if (lower.includes('mon') || lower.includes('senin')) return 0;
  if (lower.includes('tue') || lower.includes('selasa')) return 1;
  if (lower.includes('wed') || lower.includes('rabu')) return 2;
  if (lower.includes('thu') || lower.includes('kamis')) return 3;
  if (lower.includes('fri') || lower.includes('jumat') || lower.includes("jum'at")) return 4;
  if (lower.includes('sat') || lower.includes('sabtu')) return 5;
  if (lower.includes('sun') || lower.includes('minggu')) return 6;

  try {
    const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`);
    if (!isNaN(d.getTime())) {
      const day = d.getDay();
      return day === 0 ? 6 : day - 1;
    }
  } catch {
    // fallback
  }

  const today = new Date().getDay();
  return today === 0 ? 6 : today - 1;
}

export type WeekStartDay = 'monday' | 'sunday';

/**
 * Returns the active default week-start preference.
 * Reads seamlessly from browser localStorage ('focient_week_start_day') and defaults to 'monday'.
 */
export function getDefaultWeekStartDay(): WeekStartDay {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem('focient_week_start_day');
      if (saved === 'sunday' || saved === 'monday') return saved;
    } catch (err) {
      console.warn('[date-utils] Unable to read week_start_day from storage:', err);
    }
  }
  return 'monday';
}

export function getCurrentWeekStartDate(referenceDate?: Date, weekStart: WeekStartDay = getDefaultWeekStartDay()): Date {
  const base = referenceDate ? new Date(referenceDate) : new Date();
  const currentDay = base.getDay(); // 0 is Sun, 1 is Mon, ..., 6 is Sat
  let diffToStart = 0;
  if (weekStart === 'sunday') {
    diffToStart = -currentDay;
  } else {
    diffToStart = currentDay === 0 ? -6 : 1 - currentDay;
  }
  const start = new Date(base);
  start.setDate(base.getDate() + diffToStart);
  start.setHours(0, 0, 0, 0);
  return start;
}

export function getCurrentWeekMonday(referenceDate?: Date): Date {
  return getCurrentWeekStartDate(referenceDate, 'monday');
}

export function getWeekDayDate(dayIndex: number, referenceDate?: Date, weekStart: WeekStartDay = getDefaultWeekStartDay()): Date {
  const start = getCurrentWeekStartDate(referenceDate, weekStart);
  const d = new Date(start);
  d.setDate(start.getDate() + dayIndex);
  return d;
}

export function getWeekDayKeys(
  weekStart: WeekStartDay = getDefaultWeekStartDay(),
  locale: 'id' | 'en' = 'en'
): string[] {
  if (weekStart === 'sunday') {
    return locale === 'id'
      ? ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
      : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  }
  return locale === 'id'
    ? ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']
    : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
}

export function getWeekRangeBadge(weekStart: WeekStartDay = getDefaultWeekStartDay(), locale: 'id' | 'en' = 'en'): string {
  if (weekStart === 'sunday') {
    return locale === 'id' ? 'Min - Sab' : 'Sun - Sat';
  }
  return locale === 'id' ? 'Sen - Min' : 'Mon - Sun';
}

export function getDayOfWeekName(dayIndex: number, locale: 'id' | 'en' = 'en', weekStart: WeekStartDay = getDefaultWeekStartDay()): string {
  const namesEnMonday = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const namesIdMonday = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
  const namesEnSunday = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const namesIdSunday = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

  if (weekStart === 'sunday') {
    return locale === 'id' ? namesIdSunday[dayIndex] || 'Hari' : namesEnSunday[dayIndex] || 'Day';
  }
  return locale === 'id' ? namesIdMonday[dayIndex] || 'Hari' : namesEnMonday[dayIndex] || 'Day';
}

export function isTodayDayOfWeek(dayIndex: number, weekStart: WeekStartDay = getDefaultWeekStartDay()): boolean {
  const today = new Date().getDay(); // 0 = Sun, 1 = Mon ...
  if (weekStart === 'sunday') {
    return today === dayIndex;
  }
  const todayIndex = today === 0 ? 6 : today - 1;
  return todayIndex === dayIndex;
}

export interface TaskRecurrenceInfo {
  isRecurring?: boolean;
  recurrencePattern?: 'daily' | 'weekdays' | 'weekly' | 'custom' | string;
  recurrenceDays?: number[];
  recurrenceExcludedDates?: string[] | string | null;
  recurrenceCompletedDates?: string[] | string | null;
}

export const RECURRENCE_DONE_PREFIX = 'done:';

export function formatDateToLocalISO(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function extractRawMarkerArray(raw?: string[] | string | null): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.filter((x): x is string => typeof x === 'string');
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.filter((x): x is string => typeof x === 'string');
        }
      } catch {
        return [];
      }
    }
    return trimmed.split(',').map((s) => s.trim());
  }
  return [];
}

/**
 * Splits persisted recurrence date markers into skipped/deleted dates ('YYYY-MM-DD')
 * and per-date completed occurrence markers ('done:YYYY-MM-DD').
 */
export function parseRecurrenceDateMarkers(
  rawExcluded?: string[] | string | null,
  rawCompleted?: string[] | string | null
): { excludedDates: string[]; completedDates: string[] } {
  const excludedSet = new Set<string>();
  const completedSet = new Set<string>();

  for (const item of extractRawMarkerArray(rawExcluded)) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (trimmed.toLowerCase().startsWith(RECURRENCE_DONE_PREFIX)) {
      const iso = normalizeToISODate(trimmed.slice(RECURRENCE_DONE_PREFIX.length).trim());
      if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) completedSet.add(iso);
    } else {
      const iso = normalizeToISODate(trimmed);
      if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) excludedSet.add(iso);
    }
  }

  for (const item of extractRawMarkerArray(rawCompleted)) {
    const clean = item.trim().toLowerCase().startsWith(RECURRENCE_DONE_PREFIX)
      ? item.trim().slice(RECURRENCE_DONE_PREFIX.length).trim()
      : item.trim();
    const iso = normalizeToISODate(clean);
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) completedSet.add(iso);
  }

  return {
    excludedDates: Array.from(excludedSet),
    completedDates: Array.from(completedSet),
  };
}

/**
 * Encodes skipped dates ('YYYY-MM-DD') and completed dates ('done:YYYY-MM-DD')
 * into a single string array stored in `tasks.recurrenceExcludedDates` without schema changes.
 */
export function serializeRecurrenceDateMarkers(
  excludedDates?: readonly string[] | string | null,
  completedDates?: readonly string[] | string | null
): string[] {
  const { excludedDates: cleanEx, completedDates: cleanDone } = parseRecurrenceDateMarkers(
    excludedDates as string[] | string | null,
    completedDates as string[] | string | null
  );
  return [
    ...cleanEx,
    ...cleanDone.map((iso) => `${RECURRENCE_DONE_PREFIX}${iso}`),
  ];
}

/**
 * Parses a date string (ISO, slash format, Indonesian date, English date, or relative keyword)
 * into a Date object normalized to midnight (00:00:00.000). Returns null if unparseable.
 */
export function parseDateString(dateStr: string | null | undefined): Date | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  const lower = trimmed.toLowerCase();

  const now = new Date();
  // 1. Relative keyword "today" / "hari ini"
  if (lower === 'today' || lower === 'hari ini' || lower.includes('(today)') || lower.includes('(hari ini)')) {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  // 2. Relative keyword "tomorrow" / "besok"
  if (lower === 'tomorrow' || lower === 'besok') {
    const tom = new Date(now.getTime() + 86400000);
    return new Date(tom.getFullYear(), tom.getMonth(), tom.getDate());
  }

  // 3. ISO format: YYYY-MM-DD
  const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return new Date(parseInt(isoMatch[1], 10), parseInt(isoMatch[2], 10) - 1, parseInt(isoMatch[3], 10));
  }

  // 4. Slash format: DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmyMatch) {
    return new Date(parseInt(dmyMatch[3], 10), parseInt(dmyMatch[2], 10) - 1, parseInt(dmyMatch[1], 10));
  }

  // 5. Indonesian month map
  const idMonths: Record<string, number> = {
    januari: 0, jan: 0,
    februari: 1, feb: 1,
    maret: 2, mar: 2,
    april: 3, apr: 3,
    mei: 4,
    juni: 5, jun: 5,
    juli: 6, jul: 6,
    agustus: 7, agu: 7, ags: 7,
    september: 8, sep: 8,
    oktober: 9, okt: 9,
    november: 10, nov: 10,
    desember: 11, des: 11,
  };

  for (const [mName, mIdx] of Object.entries(idMonths)) {
    if (lower.includes(mName)) {
      const dayBeforeMatch = trimmed.match(new RegExp(`(?:\\b)(\\d{1,2})\\s+${mName}`, 'i'));
      const dayAfterMatch = trimmed.match(new RegExp(`${mName}\\s+(\\d{1,2})`, 'i'));
      const foundDay = dayBeforeMatch ? parseInt(dayBeforeMatch[1], 10) : (dayAfterMatch ? parseInt(dayAfterMatch[1], 10) : null);
      if (foundDay !== null) {
        const yMatch = trimmed.match(/\b(20\d{2})\b/);
        const y = yMatch ? parseInt(yMatch[1], 10) : now.getFullYear();
        return new Date(y, mIdx, foundDay);
      }
    }
  }

  // 6. English Date.parse()
  const parsed = Date.parse(trimmed);
  if (!isNaN(parsed)) {
    const d = new Date(parsed);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  return null;
}

/**
 * Checks whether a task's dateDisplay matches a specific target calendar Date.
 * Accurately parses ISO dates (YYYY-MM-DD), formatted English dates,
 * Indonesian localized dates ("6 November 2026", "Jumat, 6 November 2026"),
 * and relative keywords ("today", "hari ini").
 * Supports repetitive / recurring schedules (daily, weekdays, weekly, custom days).
 * Prevents false substring matches (e.g. day 1 or 2 matching year "2026" or month "11").
 */
export function isTaskOnDate(
  taskDateDisplay: string | undefined | null,
  targetDate: Date,
  recurrence?: TaskRecurrenceInfo,
  referenceToday?: Date
): boolean {
  // 0. Repetitive / recurring task evaluation
  if (recurrence?.isRecurring) {
    const today = referenceToday ? new Date(referenceToday) : new Date();
    today.setHours(0, 0, 0, 0);

    const targetMidnight = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
    const targetISO = `${targetDate.getFullYear()}-${String(targetDate.getMonth() + 1).padStart(2, '0')}-${String(targetDate.getDate()).padStart(2, '0')}`;

    // Single-day skipped / deleted occurrences MUST NOT render on that excluded calendar date
    // (Note: 'done:YYYY-MM-DD' markers represent completed occurrences and must remain visible on that date)
    if (recurrence.recurrenceExcludedDates) {
      const { excludedDates } = parseRecurrenceDateMarkers(recurrence.recurrenceExcludedDates);
      if (excludedDates.includes(targetISO)) {
        return false;
      }
    }

    // Recurring schedules MUST NOT show on past days prior to today
    if (targetMidnight.getTime() < today.getTime()) {
      return false;
    }

    // If the task has a specific start date in taskDateDisplay, do not show prior to that start date
    if (taskDateDisplay) {
      const parsedStart = parseDateString(taskDateDisplay);
      if (parsedStart && targetMidnight.getTime() < parsedStart.getTime()) {
        return false;
      }
    }

    const pattern = recurrence.recurrencePattern || 'daily';
    const dayOfWeek = targetDate.getDay(); // 0 = Sunday, 1 = Monday, ..., 6 = Saturday

    if (pattern === 'daily') {
      return true;
    }
    if (pattern === 'weekdays') {
      return dayOfWeek >= 1 && dayOfWeek <= 5;
    }
    if (pattern === 'custom' && Array.isArray(recurrence.recurrenceDays) && recurrence.recurrenceDays.length > 0) {
      return recurrence.recurrenceDays.includes(dayOfWeek);
    }
    if (pattern === 'weekly') {
      if (taskDateDisplay) {
        const originDayIndex = getDayOfWeekIndex(taskDateDisplay);
        const targetDayIndex = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
        return originDayIndex === targetDayIndex;
      }
      return true;
    }
  }

  if (!taskDateDisplay) return false;
  const trimmed = taskDateDisplay.trim();
  const lower = trimmed.toLowerCase();

  const targetYear = targetDate.getFullYear();
  const targetMonth = targetDate.getMonth(); // 0 - 11
  const targetDay = targetDate.getDate(); // 1 - 31

  // 1. Relative keyword "today" / "hari ini"
  const now = new Date();
  const isTargetToday =
    targetYear === now.getFullYear() &&
    targetMonth === now.getMonth() &&
    targetDay === now.getDate();
  if ((lower === 'today' || lower === 'hari ini' || lower.includes('(today)') || lower.includes('(hari ini)')) && isTargetToday) {
    return true;
  }

  // 2. Relative keyword "tomorrow" / "besok"
  const tomorrow = new Date(now.getTime() + 86400000);
  const isTargetTomorrow =
    targetYear === tomorrow.getFullYear() &&
    targetMonth === tomorrow.getMonth() &&
    targetDay === tomorrow.getDate();
  if ((lower === 'tomorrow' || lower === 'besok') && isTargetTomorrow) {
    return true;
  }

  // 3. ISO format: YYYY-MM-DD
  const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const y = parseInt(isoMatch[1], 10);
    const m = parseInt(isoMatch[2], 10) - 1;
    const d = parseInt(isoMatch[3], 10);
    return y === targetYear && m === targetMonth && d === targetDay;
  }

  // 4. Slash format: DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmyMatch) {
    const d = parseInt(dmyMatch[1], 10);
    const m = parseInt(dmyMatch[2], 10) - 1;
    const y = parseInt(dmyMatch[3], 10);
    return y === targetYear && m === targetMonth && d === targetDay;
  }

  // 5. Indonesian month map
  const idMonths: Record<string, number> = {
    januari: 0, jan: 0,
    februari: 1, feb: 1,
    maret: 2, mar: 2,
    april: 3, apr: 3,
    mei: 4,
    juni: 5, jun: 5,
    juli: 6, jul: 6,
    agustus: 7, agu: 7, ags: 7,
    september: 8, sep: 8,
    oktober: 9, okt: 9,
    november: 10, nov: 10,
    desember: 11, des: 11,
  };

  for (const [mName, mIdx] of Object.entries(idMonths)) {
    if (lower.includes(mName)) {
      if (mIdx !== targetMonth) return false;
      // Find day number adjacent to month name or standalone in string
      // e.g. "Jumat, 6 November 2026" or "6 November 2026"
      const dayBeforeMatch = trimmed.match(new RegExp(`(?:\\b)(\\d{1,2})\\s+${mName}`, 'i'));
      const dayAfterMatch = trimmed.match(new RegExp(`${mName}\\s+(\\d{1,2})`, 'i'));
      const foundDay = dayBeforeMatch ? parseInt(dayBeforeMatch[1], 10) : (dayAfterMatch ? parseInt(dayAfterMatch[1], 10) : null);
      if (foundDay !== null) {
        const yMatch = trimmed.match(/\b(20\d{2})\b/);
        if (yMatch) {
          const y = parseInt(yMatch[1], 10);
          return y === targetYear && foundDay === targetDay;
        }
        return foundDay === targetDay;
      }
    }
  }

  // 6. Standard English Date.parse() for formats like "Friday, November 6, 2026"
  const parsed = Date.parse(trimmed);
  if (!isNaN(parsed)) {
    const d = new Date(parsed);
    return (
      d.getFullYear() === targetYear &&
      d.getMonth() === targetMonth &&
      d.getDate() === targetDay
    );
  }

  // 7. Weekday-only fallback (e.g. "Monday" / "Senin" without explicit dates)
  // Non-recurring tasks MUST NOT repeat across all weeks or future months.
  // When a non-recurring task only has a weekday name, strictly confine it to the current/reference week.
  if (!/\d/.test(trimmed)) {
    const enDays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const idDays = ['minggu', 'senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu'];
    const targetDayOfWeek = targetDate.getDay();
    for (let i = 0; i < 7; i++) {
      if (lower.startsWith(enDays[i]) || lower.startsWith(idDays[i])) {
        if (i !== targetDayOfWeek) return false;

        // If recurrence is not enabled, do NOT repeat indefinitely across all weeks & months!
        const refDate = referenceToday ? new Date(referenceToday) : new Date();
        const refMonday = getCurrentWeekMonday(refDate);
        const refSunday = new Date(refMonday);
        refSunday.setDate(refMonday.getDate() + 6);
        refSunday.setHours(23, 59, 59, 999);

        const targetTime = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), 12, 0, 0).getTime();
        return targetTime >= refMonday.getTime() && targetTime <= refSunday.getTime();
      }
    }
  }

  return false;
}

export interface RecurringTaskStatusShape {
  status: 'todo' | 'inProgress' | 'completed';
  dateDisplay?: string;
  isRecurring?: boolean;
  recurrenceExcludedDates?: string[] | string | null;
  recurrenceCompletedDates?: string[] | string | null;
  completedAt?: string;
  actualDurationMinutes?: number;
  startedAt?: string;
  accumulatedFocusSeconds?: number;
  isFocusPaused?: boolean;
}

function resolveTargetDateISO(targetDate: Date | string | undefined | null): string {
  if (targetDate instanceof Date && !Number.isNaN(targetDate.getTime())) {
    return formatDateToLocalISO(targetDate);
  }
  if (typeof targetDate === 'string' && targetDate.trim()) {
    const iso = normalizeToISODate(targetDate.trim());
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
    const parsed = parseDateString(targetDate.trim());
    if (parsed) return formatDateToLocalISO(parsed);
  }
  return formatDateToLocalISO(new Date());
}

/**
 * Determines whether a task (regular or recurring) is completed on a specific calendar date.
 * For recurring tasks, completion is tracked independently per date so completing today's
 * occurrence never marks tomorrow's or future occurrences as completed.
 */
export function isTaskCompletedOnDate(
  task: Pick<
    RecurringTaskStatusShape,
    'status' | 'isRecurring' | 'recurrenceExcludedDates' | 'recurrenceCompletedDates' | 'completedAt'
  >,
  targetDate: Date | string
): boolean {
  if (!task.isRecurring) {
    return task.status === 'completed';
  }
  const targetISO = resolveTargetDateISO(targetDate);
  const { completedDates } = parseRecurrenceDateMarkers(
    task.recurrenceExcludedDates,
    task.recurrenceCompletedDates
  );
  if (completedDates.includes(targetISO)) {
    return true;
  }
  // Legacy fallback if an unhealed recurring record still has status === 'completed'
  if (task.status === 'completed') {
    if (task.completedAt) {
      const dt = new Date(task.completedAt);
      if (!Number.isNaN(dt.getTime())) {
        return formatDateToLocalISO(dt) === targetISO;
      }
    }
    return false;
  }
  return false;
}

/**
 * Normalizes any legacy recurring task that had its shared master `status` persisted as `'completed'`
 * into date-scoped `recurrenceCompletedDates` with master `status: 'todo'`.
 */
export function healLegacyRecurringTaskState<T extends RecurringTaskStatusShape>(task: T): T {
  if (!task.isRecurring) return task;
  const { excludedDates, completedDates } = parseRecurrenceDateMarkers(
    task.recurrenceExcludedDates,
    task.recurrenceCompletedDates
  );
  const completedSet = new Set<string>(completedDates);
  let nextStatus = task.status;

  if (task.status === 'completed') {
    let inferredISO = '';
    if (task.completedAt) {
      const dt = new Date(task.completedAt);
      if (!Number.isNaN(dt.getTime())) {
        inferredISO = formatDateToLocalISO(dt);
      }
    }
    if (!inferredISO && task.dateDisplay) {
      const norm = normalizeToISODate(task.dateDisplay);
      if (/^\d{4}-\d{2}-\d{2}$/.test(norm)) inferredISO = norm;
    }
    if (!inferredISO) {
      inferredISO = formatDateToLocalISO(new Date());
    }
    completedSet.add(inferredISO);
    nextStatus = 'todo';
  }

  return {
    ...task,
    status: nextStatus,
    recurrenceExcludedDates: excludedDates.length > 0 ? excludedDates : undefined,
    recurrenceCompletedDates: completedSet.size > 0 ? Array.from(completedSet) : undefined,
  };
}

/**
 * Produces an independent per-date occurrence snapshot for a task (regular or recurring)
 * without sharing mutable completion state across different calendar dates.
 */
export function projectTaskForDate<T extends RecurringTaskStatusShape>(
  task: T,
  targetDate: Date | string
): T {
  if (!task.isRecurring) {
    return task;
  }
  const targetISO = resolveTargetDateISO(targetDate);
  const todayISO = formatDateToLocalISO(new Date());
  const completedOnTarget = isTaskCompletedOnDate(task, targetISO);

  if (completedOnTarget) {
    let resolvedCompletedAt = `${targetISO}T12:00:00.000Z`;
    let matchesRecordedTimestampDate = false;
    if (task.completedAt) {
      const dt = new Date(task.completedAt);
      if (!Number.isNaN(dt.getTime()) && formatDateToLocalISO(dt) === targetISO) {
        resolvedCompletedAt = task.completedAt;
        matchesRecordedTimestampDate = true;
      }
    }
    return {
      ...task,
      dateDisplay: targetISO,
      status: 'completed',
      isFocusPaused: false,
      startedAt: undefined,
      accumulatedFocusSeconds: undefined,
      completedAt: resolvedCompletedAt,
      actualDurationMinutes: matchesRecordedTimestampDate ? task.actualDurationMinutes : undefined,
    };
  }

  // Not completed on targetISO: keep active focus timer state ONLY on today's live session;
  // all future/other occurrences reset cleanly to pending ('todo') with null/undefined completion fields.
  const isActiveTodaySession = task.status === 'inProgress' && targetISO === todayISO;
  return {
    ...task,
    dateDisplay: targetISO,
    status: isActiveTodaySession ? 'inProgress' : 'todo',
    completedAt: undefined,
    actualDurationMinutes: isActiveTodaySession ? task.actualDurationMinutes : undefined,
    startedAt: isActiveTodaySession ? task.startedAt : undefined,
    accumulatedFocusSeconds: isActiveTodaySession ? task.accumulatedFocusSeconds : undefined,
    isFocusPaused: isActiveTodaySession ? task.isFocusPaused : false,
  };
}
