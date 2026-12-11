import { notFound, ok, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { logAudit } from '@/lib/page';

type Ctx = { params: Promise<{ id: string }> };

export const DELETE = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/sales', 'sales.targets.manage');
  const { id } = await params;
  const t = await auth.db.salesTarget.findFirst({ where: { id } });
  if (!t) throw notFound('Target');
  await auth.db.$transaction(async (tx) => {
    await tx.salesTarget.delete({ where: { id } });
    await logAudit(tx, auth, request, { action: 'DELETE', entity: 'SalesTarget', entityId: id, summary: 'Removed a sales target' });
  });
  return ok({ id });
});
