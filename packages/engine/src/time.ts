import type { CapacityStatus } from '@focient/contracts';

/**
 * Parses either 24-hour ("09:30") or 12-hour ("09:30 AM" / "5:00 PM") time strings
 * into minutes since midnight [0..1439]. Returns null when unparseable.
 */
export function parseTimeToMinutes(timeStr?: string | null): number | null {
  if (!timeStr) return null;
  const trimmed = timeStr.trim().toUpperCase();
  if (!trimmed) return null;

  const isPm = trimmed.includes('PM');
  const isAm = trimmed.includes('AM');
  const clean = trimmed.replace('AM', '').replace('PM', '').trim();
  const parts = clean.split(':');
  if (parts.length < 1 || parts.length > 2) return null;

  let hour = Number.parseInt(parts[0], 10);
  const minute = Number.parseInt(parts[1] ?? '0', 10);
  if (Number.isNaN(hour) || Number.isNaN(minute)) return null;
  if (minute < 0 || minute > 59) return null;

  if (isPm && hour < 12) hour += 12;
  if (isAm && hour === 12) hour = 0;
  if (hour < 0 || hour > 23) return null;

  return hour * 60 + minute;
}

/**
 * Formats minutes since midnight into canonical 24-hour "HH:MM" notation.
 */
export function formatMinutesToTime24(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hh = Math.floor(normalized / 60);
  const mm = normalized % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Computes daily work capacity in minutes from start and end work hours.
 * Falls back to 480 minutes (8 hours) when inputs are missing or invalid.
 */
export function calculateWorkCapacityMinutes(
  startHour?: string | null,
  endHour?: string | null,
  fallbackMinutes = 480
): number {
  const start = parseTimeToMinutes(startHour);
  const end = parseTimeToMinutes(endHour);
  if (start === null || end === null) return fallbackMinutes;
  const diff = end - start;
  return diff > 0 ? diff : fallbackMinutes;
}

/**
 * Classifies a daily workload percentage into FoCient's 4-tier anti-burnout scale.
 */
export function classifyCapacityStatus(percentage: number): CapacityStatus {
  if (percentage < 50) return 'LIGHT';
  if (percentage <= 75) return 'OPTIMAL';
  if (percentage <= 90) return 'NEAR_CAPACITY';
  return 'OVERLOAD';
}
