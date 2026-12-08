/**
 * Calendar dates are stored as @db.Date (UTC midnight of that day) and computed in the
 * company's time zone. India is the default.
 */
export const DEFAULT_TZ = 'Asia/Kolkata';

/** YYYY-MM-DD of a moment, as seen in the given time zone. */
export function localDateString(moment = new Date(), timeZone = DEFAULT_TZ): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(moment);
}

/** A @db.Date value for a YYYY-MM-DD string. */
export function dateOnly(isoDate: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) throw new Error(`Not a YYYY-MM-DD date: ${isoDate}`);
  return new Date(`${isoDate}T00:00:00.000Z`);
}

/** Today's calendar date in a time zone, as a @db.Date value. */
export function today(timeZone = DEFAULT_TZ): Date {
  return dateOnly(localDateString(new Date(), timeZone));
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

/**
 * Financial-year label. India runs April–March ("2026-27"); elsewhere the calendar year ("2026").
 */
export function financialYear(moment = new Date(), country = 'IN', timeZone = DEFAULT_TZ): string {
  const [y, m] = localDateString(moment, timeZone).split('-').map(Number);
  if (country !== 'IN') return String(y);
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

export function formatDate(value: Date | string | null | undefined, timeZone = DEFAULT_TZ, locale = 'en-IN'): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat(locale, { timeZone, day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value));
}
