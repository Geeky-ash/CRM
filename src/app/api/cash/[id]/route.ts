import { HttpError, notFound, ok, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { logAudit } from '@/lib/page';

type Ctx = { params: Promise<{ id: string }> };

export const DELETE = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/finance', 'finance.manage');
  const { id } = await params;
  const e = await auth.db.cashEntry.findFirst({ where: { id } });
  if (!e) throw notFound('Entry');
  if (e.category === 'Invoice payment' || e.category === 'Purchase payment') throw new HttpError(409, 'This entry comes from a payment record and cannot be deleted here.');
  await auth.db.$transaction(async (tx) => {
    await tx.cashEntry.delete({ where: { id } });
    await logAudit(tx, auth, request, { action: 'DELETE', entity: 'CashEntry', entityId: id, summary: `Deleted ${e.description}`, before: { amount: e.amount.toFixed(2), type: e.type } });
  });
  return ok({ id });
});
