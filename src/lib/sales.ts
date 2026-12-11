import type { PeriodType } from '@prisma/client';
import { addDays, dateOnly } from '@/lib/dates';
import type { Db } from '@/lib/db';

/** The calendar period (start inclusive, end exclusive, as @db.Date values) containing a day. */
export function periodRange(type: PeriodType, isoDay: string) {
  const d = dateOnly(isoDay);
  if (type === 'DAILY') return { start: d, end: addDays(d, 1) };
  if (type === 'WEEKLY') {
    const start = addDays(d, -((d.getUTCDay() + 6) % 7)); // Monday
    return { start, end: addDays(start, 7) };
  }
  const start = dateOnly(`${isoDay.slice(0, 7)}-01`);
  const next = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  return { start, end: next };
}

/** The instant a local calendar day starts in a time zone (for comparing with timestamps). */
export function zonedStart(day: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(day)
    .reduce<Record<string, number>>((a, p) => (p.type === 'literal' ? a : { ...a, [p.type]: Number(p.value) }), {});
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return new Date(day.getTime() - (asUtc - day.getTime()));
}

export function periodLabel(type: PeriodType, start: Date) {
  const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-IN', { ...o, timeZone: 'UTC' }).format(start);
  if (type === 'MONTHLY') return fmt({ month: 'long', year: 'numeric' });
  if (type === 'WEEKLY') return `Week of ${fmt({ day: 'numeric', month: 'short', year: 'numeric' })}`;
  return fmt({ day: 'numeric', month: 'short', year: 'numeric' });
}

/** Won deals per owner in a period: deal value and count, from leads that reached a WON stage. */
export async function achievements(db: Db, timeZone: string, start: Date, end: Date) {
  const rows = await db.lead.groupBy({
    by: ['assignedToId'],
    where: { wonAt: { gte: zonedStart(start, timeZone), lt: zonedStart(end, timeZone) }, assignedToId: { not: null } },
    _sum: { dealValue: true },
    _count: true,
  });
  return new Map(rows.map((r) => [r.assignedToId!, { amount: Number(r._sum.dealValue ?? 0), deals: r._count }]));
}
