/**
 * =============================================================================
 * BillBuddy AI — Deterministic Warranty Date & India Time (IST) Calculations
 * =============================================================================
 * Feature Overview:
 *   Computes warrantyExpiry, returnBy, daysLeft, and warrantyStatus strictly
 *   in server code using India Standard Time (Asia/Kolkata) and exact calendar
 *   month-end clamping (31 Jan + 1 month = 28 Feb or 29 Feb in leap years).
 *
 * Use Cases:
 *   1. Strict ISO Date Parsing: Rejects malformed or impossible calendar dates.
 *   2. Month-End Clamping: Matches Python dateutil.relativedelta semantics so
 *      month additions never overflow into the following month.
 *   3. India Time Alignment: Anchors "today" strictly to Asia/Kolkata so days
 *      remaining match Indian consumer warranty timelines regardless of server
 *      UTC clock.
 * =============================================================================
 */

import { APP_CONFIG } from './config.ts';
import { logFunctionCall } from './logger.ts';

export interface WarrantyTimelineFacts {
  warrantyExpiry: string | null;
  returnBy: string | null;
  daysLeft: number | null;
  warrantyStatus: 'active' | 'expired' | 'unknown';
  todayIst: string;
}

const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Return today's calendar date in Asia/Kolkata (IST) formatted as YYYY-MM-DD.
 *
 * @returns ISO date string representing today in India time.
 */
export function getTodayIstIso(): string {
  logFunctionCall('getTodayIstIso', { timezone: APP_CONFIG.timezone });
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_CONFIG.timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

/**
 * Validate and parse a YYYY-MM-DD string into integer year, month (1-12), day.
 *
 * @param dateStr Candidate ISO calendar date string.
 * @returns Tuple of { year, month, day } or null if invalid.
 */
export function parseIsoCalendarDate(
  dateStr: string | null | undefined,
): { year: number; month: number; day: number } | null {
  logFunctionCall('parseIsoCalendarDate', { dateStr });
  if (!dateStr || typeof dateStr !== 'string') {
    return null;
  }
  const trimmed = dateStr.trim();
  const match = ISO_DATE_REGEX.exec(trimmed);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/**
 * Format year, month (1-12), day integers into a YYYY-MM-DD string.
 *
 * @param year Four-digit year.
 * @param month 1-based month.
 * @param day 1-based day of month.
 * @returns ISO YYYY-MM-DD string.
 */
function formatIsoDate(year: number, month: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Add whole calendar months to a date, clamping day-of-month to the target
 * month's last valid day (e.g., 2026-01-31 + 1 month -> 2026-02-28).
 *
 * @param base Parsed base date.
 * @param months Non-negative integer months to add.
 * @returns Resulting ISO date string.
 */
export function addMonthsClamped(
  base: { year: number; month: number; day: number },
  months: number,
): string {
  logFunctionCall('addMonthsClamped', { base, months });
  const zeroBasedMonth = base.month - 1 + months;
  const targetYear = base.year + Math.floor(zeroBasedMonth / 12);
  const targetMonthIndex = ((zeroBasedMonth % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonthIndex + 1, 0)).getUTCDate();
  const clampedDay = Math.min(base.day, lastDayOfTargetMonth);
  return formatIsoDate(targetYear, targetMonthIndex + 1, clampedDay);
}

/**
 * Add whole calendar days to a date.
 *
 * @param base Parsed base date.
 * @param days Non-negative integer days to add.
 * @returns Resulting ISO date string.
 */
export function addDaysCalendar(
  base: { year: number; month: number; day: number },
  days: number,
): string {
  logFunctionCall('addDaysCalendar', { base, days });
  const utc = new Date(Date.UTC(base.year, base.month - 1, base.day + days));
  return formatIsoDate(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate());
}

/**
 * Calculate integer day difference (targetIso - referenceIso).
 *
 * @param targetIso Target YYYY-MM-DD string.
 * @param referenceIso Reference YYYY-MM-DD string (today in IST).
 * @returns Whole number of days between dates.
 */
function diffIsoDays(targetIso: string, referenceIso: string): number {
  const t = parseIsoCalendarDate(targetIso);
  const r = parseIsoCalendarDate(referenceIso);
  if (!t || !r) return 0;
  const msTarget = Date.UTC(t.year, t.month - 1, t.day);
  const msRef = Date.UTC(r.year, r.month - 1, r.day);
  return Math.round((msTarget - msRef) / 86400000);
}

/**
 * Calculate deterministic warrantyExpiry, returnBy, daysLeft, and warrantyStatus
 * in India Standard Time (Asia/Kolkata).
 *
 * @param purchaseDateStr Validated YYYY-MM-DD purchase date or null.
 * @param warrantyMonths Whole months of warranty coverage or null.
 * @param returnDays Whole days of return window or null.
 * @returns Calculated WarrantyTimelineFacts object.
 */
export function calculateWarrantyFacts(
  purchaseDateStr: string | null,
  warrantyMonths: number | null,
  returnDays: number | null,
): WarrantyTimelineFacts {
  logFunctionCall('calculateWarrantyFacts', { purchaseDateStr, warrantyMonths, returnDays });
  const todayIst = getTodayIstIso();
  const parsedPurchase = parseIsoCalendarDate(purchaseDateStr);

  if (!parsedPurchase) {
    return {
      warrantyExpiry: null,
      returnBy: null,
      daysLeft: null,
      warrantyStatus: 'unknown',
      todayIst,
    };
  }

  let warrantyExpiry: string | null = null;
  let daysLeft: number | null = null;
  let warrantyStatus: 'active' | 'expired' | 'unknown' = 'unknown';

  if (typeof warrantyMonths === 'number' && Number.isInteger(warrantyMonths) && warrantyMonths >= 0) {
    warrantyExpiry = addMonthsClamped(parsedPurchase, warrantyMonths);
    daysLeft = diffIsoDays(warrantyExpiry, todayIst);
    warrantyStatus = daysLeft >= 0 ? 'active' : 'expired';
  }

  let returnBy: string | null = null;
  if (typeof returnDays === 'number' && Number.isInteger(returnDays) && returnDays >= 0) {
    returnBy = addDaysCalendar(parsedPurchase, returnDays);
  }

  return {
    warrantyExpiry,
    returnBy,
    daysLeft,
    warrantyStatus,
    todayIst,
  };
}
