/**
 * =============================================================================
 * BillBuddy AI — Client-Side Deterministic India Time (IST) Date Calculator
 * =============================================================================
 * Feature Overview:
 *   Computes warrantyExpiry, returnBy, daysLeft, and warrantyStatus in India
 *   Standard Time (Asia/Kolkata) with strict calendar month-end clamping
 *   (e.g., 2026-01-31 + 1 month = 2026-02-28). Mirrors backend/dates.py and
 *   server/dates.ts so user-confirmed edits on Review and live days-left counts
 *   on Passport Detail stay 100% deterministic in code, never AI.
 *
 * Use Cases:
 *   1. Review Confirmation: Recalculates warrantyExpiry and returnBy when a
 *      user corrects purchaseDate, warrantyMonths, or returnDays before saving.
 *   2. Live Passport Status: Computes today's exact days remaining in IST every
 *      time a saved Digital Warranty Passport is opened via QR scan.
 * =============================================================================
 */

import { logClientCall } from './logger.js';

const INDIA_TIMEZONE = 'Asia/Kolkata';
const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Return today's ISO calendar date (YYYY-MM-DD) in Asia/Kolkata (IST).
 *
 * @returns {string} ISO date string in IST.
 */
export function getTodayIstIso() {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: INDIA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

/**
 * Validate and parse a strict YYYY-MM-DD date string into { year, month, day }.
 *
 * @param {string | null | undefined} dateStr - Candidate date string.
 * @returns {{ year: number, month: number, day: number } | null}
 */
export function parseIsoCalendarDate(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const trimmed = dateStr.trim();
  const match = ISO_DATE_REGEX.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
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
 * Format year, 1-based month, and day into YYYY-MM-DD.
 *
 * @param {number} year
 * @param {number} month
 * @param {number} day
 * @returns {string}
 */
function formatIsoDate(year, month, day) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Add calendar months with month-end clamping (31 Jan + 1 month -> 28/29 Feb).
 *
 * @param {{ year: number, month: number, day: number }} base
 * @param {number} months
 * @returns {string}
 */
export function addMonthsClamped(base, months) {
  const zeroBasedMonth = base.month - 1 + months;
  const targetYear = base.year + Math.floor(zeroBasedMonth / 12);
  const targetMonthIndex = ((zeroBasedMonth % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonthIndex + 1, 0)).getUTCDate();
  const clampedDay = Math.min(base.day, lastDay);
  return formatIsoDate(targetYear, targetMonthIndex + 1, clampedDay);
}

/**
 * Add whole calendar days to a parsed date.
 *
 * @param {{ year: number, month: number, day: number }} base
 * @param {number} days
 * @returns {string}
 */
export function addDaysCalendar(base, days) {
  const utc = new Date(Date.UTC(base.year, base.month - 1, base.day + days));
  return formatIsoDate(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate());
}

/**
 * Calculate whole day difference (targetIso - referenceIso).
 *
 * @param {string} targetIso
 * @param {string} referenceIso
 * @returns {number | null}
 */
export function diffIsoDays(targetIso, referenceIso) {
  const t = parseIsoCalendarDate(targetIso);
  const r = parseIsoCalendarDate(referenceIso);
  if (!t || !r) return null;
  const msTarget = Date.UTC(t.year, t.month - 1, t.day);
  const msRef = Date.UTC(r.year, r.month - 1, r.day);
  return Math.round((msTarget - msRef) / 86400000);
}

/**
 * Calculate deterministic warrantyExpiry, returnBy, daysLeft, and warrantyStatus
 * in India Standard Time (Asia/Kolkata).
 *
 * @param {string | null | undefined} purchaseDateStr
 * @param {number | null | undefined} warrantyMonths
 * @param {number | null | undefined} returnDays
 * @returns {{ warrantyExpiry: string | null, returnBy: string | null, daysLeft: number | null, warrantyStatus: 'active' | 'expired' | 'unknown', todayIst: string }}
 */
export function calculateWarrantyFactsIst(purchaseDateStr, warrantyMonths, returnDays) {
  logClientCall('calculateWarrantyFactsIst', { purchaseDateStr, warrantyMonths, returnDays });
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

  let warrantyExpiry = null;
  let daysLeft = null;
  let warrantyStatus = 'unknown';

  if (typeof warrantyMonths === 'number' && Number.isInteger(warrantyMonths) && warrantyMonths >= 0) {
    warrantyExpiry = addMonthsClamped(parsedPurchase, warrantyMonths);
    daysLeft = diffIsoDays(warrantyExpiry, todayIst);
    warrantyStatus = daysLeft !== null && daysLeft >= 0 ? 'active' : 'expired';
  }

  let returnBy = null;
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

/**
 * Compute live status and days remaining in IST directly from a stored
 * warrantyExpiry ISO string.
 *
 * @param {string | null | undefined} warrantyExpiry
 * @returns {{ daysLeft: number | null, warrantyStatus: 'active' | 'expired' | 'unknown', todayIst: string }}
 */
export function computeLiveStatusFromExpiry(warrantyExpiry) {
  const todayIst = getTodayIstIso();
  if (!warrantyExpiry || !parseIsoCalendarDate(warrantyExpiry)) {
    return { daysLeft: null, warrantyStatus: 'unknown', todayIst };
  }
  const daysLeft = diffIsoDays(warrantyExpiry, todayIst);
  return {
    daysLeft,
    warrantyStatus: daysLeft !== null && daysLeft >= 0 ? 'active' : 'expired',
    todayIst,
  };
}
