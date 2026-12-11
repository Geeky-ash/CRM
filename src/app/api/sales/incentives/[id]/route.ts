import { z } from 'zod';
import { HttpError, notFound, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { today } from '@/lib/dates';
import { notify } from '@/lib/notify';
import { logAudit } from '@/lib/page';

type Ctx = { params: Promise<{ id: string }> };

/** PATCH /api/sales/incentives/:id { status } — PENDING → APPROVED → PAID (paying books an expense). */
export const PATCH = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/sales', 'sales.targets.manage');
  const { db, org } = auth;
  const { id } = await params;
  const { status } = await parseBody(request, z.object({ status: z.enum(['APPROVED', 'PAID']) }));
  const rec = await db.incentiveRecord.findFirst({ where: { id }, include: { user: { select: { name: true } } } });
  if (!rec) throw notFound('Incentive');
  const from = status === 'APPROVED' ? 'PENDING' : 'APPROVED';
  await db.$transaction(async (tx) => {
    const { count } = await tx.incentiveRecord.updateMany({ where: { id, status: from }, data: { status } });
    if (!count) throw new HttpError(409, `Only ${from.toLowerCase()} incentives can be marked ${status.toLowerCase()}.`);
    if (status === 'PAID')
      await tx.cashEntry.create({
        data: { organizationId: org.id, date: today(org.timezone), type: 'EXPENSE', category: 'Incentives', amount: rec.amount, method: 'BANK_TRANSFER', description: `Incentive to ${rec.user.name} (${rec.periodLabel})`, recordedById: auth.user.id },
      });
    await notify(tx, org.id, [rec.userId], { type: 'SUCCESS', title: `Incentive ${status.toLowerCase()}`, body: `${org.currency} ${rec.amount.toFixed(2)} for ${rec.periodLabel}`, link: '/sales' });
    await logAudit(tx, auth, request, { action: status, entity: 'IncentiveRecord', entityId: id, summary: `Incentive of ${rec.user.name} ${status.toLowerCase()}` });
  });
  return ok({ id });
});
