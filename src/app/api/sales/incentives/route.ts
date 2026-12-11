import { PeriodType } from '@prisma/client';
import { z } from 'zod';
import { ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { logAudit } from '@/lib/page';
import { periodLabel, periodRange, zonedStart } from '@/lib/sales';
import { isoDate } from '@/lib/validators';

/**
 * POST /api/sales/incentives { periodType, date } — for every target in that period with an
 * incentive rate, adds a PENDING incentive for each deal its owner won in the period.
 * Running it again only adds deals not counted yet.
 */
export const POST = route(async (request) => {
  const auth = await requireModuleApi('/sales', 'sales.targets.manage');
  const { db, org } = auth;
  const input = await parseBody(request, z.object({ periodType: z.enum(PeriodType).default('MONTHLY'), date: isoDate }));
  const { start, end } = periodRange(input.periodType, input.date);
  const targets = await db.salesTarget.findMany({ where: { periodType: input.periodType, periodStart: start, incentiveRate: { gt: 0 } } });
  let created = 0;
  await db.$transaction(async (tx) => {
    for (const t of targets) {
      const won = await tx.lead.findMany({
        where: { assignedToId: t.userId, wonAt: { gte: zonedStart(start, org.timezone), lt: zonedStart(end, org.timezone) }, dealValue: { gt: 0 } },
        select: { id: true, dealValue: true },
      });
      const done = new Set((await tx.incentiveRecord.findMany({ where: { userId: t.userId, leadId: { in: won.map((w) => w.id) } }, select: { leadId: true } })).map((r) => r.leadId));
      for (const w of won.filter((w) => !done.has(w.id))) {
        await tx.incentiveRecord.create({
          data: {
            organizationId: org.id,
            userId: t.userId,
            leadId: w.id,
            dealAmount: w.dealValue,
            ratePercent: t.incentiveRate,
            amount: w.dealValue.mul(t.incentiveRate).div(100).toDecimalPlaces(2),
            periodLabel: periodLabel(input.periodType, start),
          },
        });
        created++;
      }
    }
    if (created) await logAudit(tx, auth, request, { action: 'CREATE', entity: 'IncentiveRecord', summary: `${created} incentive${created === 1 ? '' : 's'} for ${periodLabel(input.periodType, start)}` });
  });
  return ok({ created });
});
