import { z } from 'zod';
import { clientIp, HttpError, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { today } from '@/lib/dates';
import { attendanceRules, minutesOfDay } from '@/lib/hr';

/**
 * POST /api/hr/attendance { action: 'in' | 'out' } — the signed-in person checks in or out for
 * today (company time zone). Late is decided by shift start + grace; half day by hours worked.
 */
export const POST = route(async (request) => {
  const auth = await requireModuleApi('/hr', 'hr.self');
  const { db, org, user } = auth;
  const { action } = await parseBody(request, z.object({ action: z.enum(['in', 'out']) }));
  const date = today(org.timezone);
  const now = new Date();
  const rules = await attendanceRules(db, org.id);
  const existing = await db.attendanceLog.findFirst({ where: { userId: user.id, date } });

  if (action === 'in') {
    if (existing) throw new HttpError(409, 'You have already checked in today.');
    const late = minutesOfDay(now, org.timezone) > rules.shiftStart + rules.grace;
    const log = await db.attendanceLog.create({ data: { organizationId: org.id, userId: user.id, date, checkIn: now, exception: late ? 'LATE' : 'ON_TIME', ip: clientIp(request) } });
    await db.breakLog.updateMany({ where: { userId: user.id, endedAt: null }, data: { endedAt: now } });
    await db.breakLog.create({ data: { organizationId: org.id, userId: user.id, status: 'ACTIVE' } });
    return ok(log, 201);
  }
  if (!existing) throw new HttpError(400, 'Check in first.');
  if (existing.checkOut) throw new HttpError(409, 'You have already checked out today.');
  const worked = Math.round((now.getTime() - existing.checkIn.getTime()) / 60_000);
  const log = await db.attendanceLog.update({
    where: { id: existing.id },
    data: { checkOut: now, workedMinutes: worked, exception: worked < rules.halfDayMinutes ? 'HALF_DAY' : existing.exception },
  });
  await db.breakLog.updateMany({ where: { userId: user.id, endedAt: null }, data: { endedAt: now } });
  await db.breakLog.create({ data: { organizationId: org.id, userId: user.id, status: 'OFFLINE', endedAt: now } });
  return ok(log);
});
