import { PeriodType } from '@prisma/client';
import { z } from 'zod';
import { HttpError, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { logAudit } from '@/lib/page';
import { periodRange } from '@/lib/sales';
import { isoDate, money, percent } from '@/lib/validators';

const Schema = z.object({
  userId: z.string().uuid('Pick a person'),
  periodType: z.enum(PeriodType).default('MONTHLY'),
  date: isoDate,
  targetAmount: money,
  targetDeals: z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().int().min(0).max(10000).default(0)),
  incentiveRate: percent.default(0),
});

/** POST /api/sales/targets — set (or replace) a person's target for the period containing `date`. */
export const POST = route(async (request) => {
  const auth = await requireModuleApi('/sales', 'sales.targets.manage');
  const { db, org } = auth;
  const input = await parseBody(request, Schema);
  const member = await db.membership.findFirst({ where: { userId: input.userId, status: 'ACTIVE', role: { not: 'CLIENT' } }, include: { user: { select: { name: true } } } });
  if (!member) throw new HttpError(400, 'Not an active member of your team.');
  const { start, end } = periodRange(input.periodType, input.date);
  const data = { targetAmount: input.targetAmount, targetDeals: input.targetDeals, incentiveRate: input.incentiveRate, periodEnd: end, setById: auth.user.id };
  const target = await db.$transaction(async (tx) => {
    const t = await tx.salesTarget.upsert({
      where: { organizationId_userId_periodType_periodStart: { organizationId: org.id, userId: input.userId, periodType: input.periodType, periodStart: start } },
      create: { ...data, organizationId: org.id, userId: input.userId, periodType: input.periodType, periodStart: start },
      update: data,
    });
    await logAudit(tx, auth, request, { action: 'UPDATE', entity: 'SalesTarget', entityId: t.id, summary: `${input.periodType.toLowerCase()} target for ${member.user.name}: ${input.targetAmount}` });
    return t;
  });
  return ok(target, 201);
});
