import { TIMEZONE } from '../config/constants.js';

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

const lagosFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Returns the calendar date (YYYY-MM-DD) in Africa/Lagos timezone.
 */
export function getLagosDateString(date = new Date()) {
  const parts = lagosFormatter.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return `${year}-${month}-${day}`;
}

/**
 * Validates that a string is a real calendar date in YYYY-MM-DD format
 * (rejects impossible dates such as 2026-02-31).
 */
export function isValidCalendarDate(dateStr) {
  if (typeof dateStr !== 'string') return false;
  const match = DATE_ONLY_REGEX.exec(dateStr);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) return false;

  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

/**
 * Converts a validated YYYY-MM-DD string into a UTC-midnight Date object
 * suitable for Prisma `@db.Date` columns without timezone drift.
 */
export function parseDateOnlyToUTC(dateStr) {
  if (!isValidCalendarDate(dateStr)) {
    throw new Error(`Invalid calendar date: ${dateStr}`);
  }
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

/**
 * Formats a Date (from a Prisma `@db.Date` column) back to YYYY-MM-DD.
 */
export function formatDateOnly(date) {
  if (typeof date === 'string' && isValidCalendarDate(date)) return date;
  const d = date instanceof Date ? date : new Date(date);
  const year = String(d.getUTCFullYear()).padStart(4, '0');
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns true if dateStrA is strictly after dateStrB (both YYYY-MM-DD).
 */
export function isAfterDateOnly(dateStrA, dateStrB) {
  if (!isValidCalendarDate(dateStrA) || !isValidCalendarDate(dateStrB)) {
    throw new Error('Both values must be valid YYYY-MM-DD calendar dates');
  }
  return dateStrA > dateStrB;
}
