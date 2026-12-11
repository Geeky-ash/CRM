import { z } from 'zod';
import { HttpError, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { dateOnly } from '@/lib/dates';
import { logAudit } from '@/lib/page';
import { isoDate, optionalText } from '@/lib/validators';

type Ctx = { params: Promise<{ userId: string }> };
const num = (max: number) => z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().min(0).max(max).optional());

const Schema = z.object({
  employeeCode: optionalText(30),
  pan: z.preprocess((v) => (typeof v === 'string' ? v.trim().toUpperCase() || undefined : v), z.string().regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'PAN looks like ABCDE1234F').optional()),
  joinDate: isoDate,
  casualLeaveQuota: num(60),
  sickLeaveQuota: num(60),
  earnedLeaveQuota: num(60),
  permissionHoursMonthly: num(40),
  designation: optionalText(80),
});

/** PATCH /api/hr/employees/:userId — HR keeps the employee profile and leave quotas. */
export const PATCH = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/hr', 'hr.manage');
  const { db, org } = auth;
  const { userId } = await params;
  const input = await parseBody(request, Schema);
  const member = await db.membership.findFirst({ where: { userId, role: { not: 'CLIENT' } }, include: { user: { select: { name: true } } } });
  if (!member) throw new HttpError(404, 'Not a member of your team.');
  const { designation, joinDate, ...profile } = input;
  const data = { ...profile, joinDate: dateOnly(joinDate) };
  await db.$transaction(async (tx) => {
    await tx.employeeProfile.upsert({ where: { organizationId_userId: { organizationId: org.id, userId } }, create: { ...data, organizationId: org.id, userId }, update: data });
    if (designation !== undefined) await tx.membership.update({ where: { id: member.id }, data: { designation } });
    await logAudit(tx, auth, request, { action: 'UPDATE', entity: 'EmployeeProfile', entityId: userId, summary: `Profile of ${member.user.name}` });
  });
  return ok({ userId });
});
