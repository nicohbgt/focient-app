import { normalizeTimezone, getTimezoneOffsetMinutes } from '@focient/contracts';
import type { MobileTask } from '../state/focient-types.js';
import { normalizeToISODate, parseTime24ToMinutes } from './date-utils.js';

export interface CalendarExportOptions {
  timeZone?: string;
  calendarName?: string;
}

function escapeIcsText(raw: string): string {
  return (raw || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function formatUtcTimestampForIcs(date: Date): string {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const min = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}${mm}${dd}T${hh}${min}${ss}Z`;
}

function localDateTimeToUtc(isoDate: string, startMin: number, timeZone: string): Date {
  const [yStr, mStr, dStr] = isoDate.split('-');
  const year = Number.parseInt(yStr, 10);
  const month = Number.parseInt(mStr, 10);
  const day = Number.parseInt(dStr, 10);
  const hour = Math.floor(startMin / 60);
  const minute = startMin % 60;

  const naiveUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0);
  const offsetMinutes = getTimezoneOffsetMinutes(new Date(naiveUtcMs), timeZone);
  return new Date(naiveUtcMs - offsetMinutes * 60 * 1000);
}

/**
 * Generates an RFC 5545 compliant iCalendar (.ics) document for the user's tasks,
 * converting local task dates and 24-hour times using the user's configured IANA timezone.
 */
export function generateTasksIcs(tasks: MobileTask[], options?: CalendarExportOptions): string {
  const timeZone = normalizeTimezone(options?.timeZone, 'Asia/Jakarta');
  const calendarName = escapeIcsText(options?.calendarName || 'FoCient Focus Schedule');
  const dtStamp = formatUtcTimestampForIcs(new Date());

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//FoCient//Focus & Adaptive Schedule//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${calendarName}`,
    `X-WR-TIMEZONE:${timeZone}`,
  ];

  for (const task of tasks) {
    if (task.isBacklog) continue;
    const isoDate = normalizeToISODate(task.dateDisplay);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) continue;

    const startMin = parseTime24ToMinutes(task.startHourDisplay) ?? 9 * 60;
    const durationMin = Math.max(5, task.durationMinutes || 30);
    const startUtc = localDateTimeToUtc(isoDate, startMin, timeZone);
    const endUtc = new Date(startUtc.getTime() + durationMin * 60 * 1000);

    const status = task.status === 'completed' ? 'COMPLETED' : 'CONFIRMED';
    const descriptionParts = [
      task.notes ? task.notes.trim() : '',
      `Category: ${task.categoryName || 'General'}`,
      `Focus Intensity: ${task.focusType || 'Medium'}`,
      `Priority: ${task.priority === 'top3' ? 'Top 3 Focus' : task.priority}`,
    ].filter(Boolean);

    lines.push(
      'BEGIN:VEVENT',
      `UID:${escapeIcsText(task.id)}@focient.app`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${formatUtcTimestampForIcs(startUtc)}`,
      `DTEND:${formatUtcTimestampForIcs(endUtc)}`,
      `SUMMARY:${escapeIcsText(task.title)}`,
      `CATEGORIES:${escapeIcsText(task.categoryName || 'General')}`,
      `STATUS:${status}`,
      `DESCRIPTION:${escapeIcsText(descriptionParts.join('\n'))}`,
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  const safeStr = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safeStr)) {
    return `"${safeStr.replace(/"/g, '""')}"`;
  }
  return safeStr;
}

/**
 * Generates a UTF-8 CSV export of the user's tasks (with formula-injection protection).
 */
export function generateTasksCsv(tasks: MobileTask[], timeZoneInput?: string): string {
  const timeZone = normalizeTimezone(timeZoneInput, 'Asia/Jakarta');
  const headers = [
    'ID',
    'Title',
    'Date',
    'Start Time',
    'Planned Duration (mins)',
    'Actual Duration (mins)',
    'Rest Break (mins)',
    'Category',
    'Focus Intensity',
    'Priority',
    'Status',
    'Timezone',
    'Notes',
  ];

  const rows = [headers.map(escapeCsvCell).join(',')];

  for (const task of tasks) {
    const isoDate = task.isBacklog ? 'Backlog' : normalizeToISODate(task.dateDisplay) || task.dateDisplay;
    rows.push(
      [
        task.id,
        task.title,
        isoDate,
        task.isBacklog ? '' : task.startHourDisplay,
        task.plannedDurationMinutes ?? task.durationMinutes,
        task.actualDurationMinutes ?? '',
        task.restMinutes ?? 0,
        task.categoryName,
        task.focusType,
        task.priority,
        task.status,
        timeZone,
        task.notes ?? '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return `\uFEFF${rows.join('\r\n')}\r\n`;
}

/**
 * Triggers a client-side file download in the browser.
 */
export function downloadExportFile(content: string, filename: string, mimeType: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
