/** The business runs on India time. Calendar dates are stored as @db.Date (UTC midnight of that day). */
export const BUSINESS_TZ = 'Asia/Kolkata';

/** YYYY-MM-DD of a moment, as seen in India. */
export function istDateString(moment = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: BUSINESS_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(moment);
}

/** A @db.Date value for a YYYY-MM-DD string. */
export function dateOnly(isoDate: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) throw new Error(`Not a YYYY-MM-DD date: ${isoDate}`);
  return new Date(`${isoDate}T00:00:00.000Z`);
}

/** Today's calendar date in India, as a @db.Date value. */
export function todayIst(): Date {
  return dateOnly(istDateString());
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

/** Indian financial year label, April to March, e.g. "2026-27". */
export function financialYear(moment = new Date()): string {
  const [y, m] = istDateString(moment).split('-').map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

export function formatDateIn(value: Date | string | null | undefined): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-IN', { timeZone: BUSINESS_TZ, day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value));
}
