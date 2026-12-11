import { LeaveType } from '@prisma/client';
import { z } from 'zod';
import { HttpError, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { dateOnly } from '@/lib/dates';
import { leaveBalances, leaveDays } from '@/lib/hr';
import { notify } from '@/lib/notify';
import { logAudit } from '@/lib/page';
import { isoDate, requiredText } from '@/lib/validators';

const Schema = z.object({
  type: z.enum(LeaveType),
  startDate: isoDate,
  endDate: isoDate,
  hours: z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().min(0.5).max(8).optional()),
  reason: requiredText(1000, 'Reason'),
});

/** POST /api/hr/leave — apply for leave or a short permission; HR and admins are notified. */
export const POST = route(async (request) => {
  const auth = await requireModuleApi('/hr', 'hr.self');
  const { db, org, user } = auth;
  const input = await parseBody(request, Schema);
  const permission = input.type === 'PERMISSION';
  const end = permission ? input.startDate : input.endDate;
  if (end < input.startDate) throw new HttpError(400, 'The end date is before the start date.', { endDate: ['Must be on or after the start'] });
  if (permission && !input.hours) throw new HttpError(400, 'Say how many hours.', { hours: ['Required for a permission'] });
  const days = permission ? 0 : leaveDays(input.startDate, end);
  if (!permission && days === 0) throw new HttpError(400, 'Those dates are all Sundays.');

  const clash = await db.leaveRequest.findFirst({
    where: { userId: user.id, status: { in: ['PENDING', 'APPROVED'] }, startDate: { lte: dateOnly(end) }, endDate: { gte: dateOnly(input.startDate) }, type: { not: 'PERMISSION' } },
  });
  if (clash && !permission) throw new HttpError(409, 'You already have leave on some of these days.');
  if (['CASUAL', 'SICK', 'EARNED'].includes(input.type)) {
    const left = (await leaveBalances(db, org, user.id)).rows.find((r) => r.type === input.type)!.left;
    if (days > left) throw new HttpError(400, `Only ${left} ${input.type.toLowerCase()} day${left === 1 ? '' : 's'} left this year. Apply for unpaid leave for the rest.`);
  }

  const leave = await db.$transaction(async (tx) => {
    const l = await tx.leaveRequest.create({
      data: { organizationId: org.id, userId: user.id, type: input.type, startDate: dateOnly(input.startDate), endDate: dateOnly(end), days, hours: input.hours ?? null, reason: input.reason },
    });
    const reviewers = await tx.membership.findMany({ where: { status: 'ACTIVE', role: { in: ['ADMIN', 'HR'] }, userId: { not: user.id } }, select: { userId: true } });
    await notify(tx, org.id, reviewers.map((r) => r.userId), { title: `${permission ? 'Permission' : 'Leave'} request`, body: `${user.name}: ${input.type.toLowerCase()}, ${input.startDate}${permission ? ` (${input.hours}h)` : ` to ${end}`}`, link: '/hr?tab=team' });
    await logAudit(tx, auth, request, { action: 'CREATE', entity: 'LeaveRequest', entityId: l.id, summary: `${user.name} applied for ${input.type.toLowerCase()}` });
    return l;
  });
  return ok(leave, 201);
});
