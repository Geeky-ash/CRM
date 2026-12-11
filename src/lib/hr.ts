import type { LeaveType } from '@prisma/client';
import { dateOnly, localDateString } from '@/lib/dates';
import type { Db } from '@/lib/db';
import { getSetting } from '@/lib/settings';

/** Minutes since midnight of a moment, in a time zone. */
export function minutesOfDay(moment: Date, timeZone: string) {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(moment).split(':').map(Number);
  return h * 60 + m;
}

export async function attendanceRules(db: Db, orgId: string) {
  const [shift, grace, halfDay] = await Promise.all([
    getSetting(db, orgId, 'attendance.shiftStart'),
    getSetting(db, orgId, 'attendance.graceMinutes'),
    getSetting(db, orgId, 'attendance.halfDayBelowHours'),
  ]);
  const [h, m] = String(shift).split(':').map(Number);
  return { shiftStart: h * 60 + (m || 0), grace: Number(grace), halfDayMinutes: Number(halfDay) * 60 };
}

/** Working days between two dates, inclusive, not counting Sundays. */
export function leaveDays(start: string, end: string) {
  let n = 0;
  for (let d = dateOnly(start); d <= dateOnly(end); d = new Date(d.getTime() + 86_400_000)) if (d.getUTCDay() !== 0) n++;
  return n;
}

/** Calendar-year leave balances for a person: quota (profile, else company setting) less approved days. */
export async function leaveBalances(db: Db, org: { id: string; timezone: string }, userId: string) {
  const year = localDateString(new Date(), org.timezone).slice(0, 4);
  const [profile, quotas, used] = await Promise.all([
    db.employeeProfile.findFirst({ where: { organizationId: org.id, userId } }),
    getSetting(db, org.id, 'leave.quotas'),
    db.leaveRequest.groupBy({
      by: ['type'],
      where: { organizationId: org.id, userId, status: { in: ['APPROVED', 'PENDING'] }, startDate: { gte: dateOnly(`${year}-01-01`), lte: dateOnly(`${year}-12-31`) } },
      _sum: { days: true, hours: true },
    }),
  ]);
  const q = quotas as unknown as Record<string, number>;
  const quota: Partial<Record<LeaveType, number>> = {
    CASUAL: Number(profile?.casualLeaveQuota ?? q.CASUAL ?? 12),
    SICK: Number(profile?.sickLeaveQuota ?? q.SICK ?? 8),
    EARNED: Number(profile?.earnedLeaveQuota ?? q.EARNED ?? 15),
  };
  const usedOf = (t: LeaveType) => Number(used.find((u) => u.type === t)?._sum.days ?? 0);
  return {
    year,
    permissionHoursMonthly: Number(profile?.permissionHoursMonthly ?? 4),
    rows: (['CASUAL', 'SICK', 'EARNED'] as const).map((t) => ({ type: t, quota: quota[t]!, used: usedOf(t), left: quota[t]! - usedOf(t) })),
  };
}
