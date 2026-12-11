import { notFound, ok, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { logAudit } from '@/lib/page';

type Ctx = { params: Promise<{ id: string }> };

/** DELETE — disconnect; its campaigns stay for reporting. */
export const DELETE = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/marketing', 'marketing.manage');
  const { id } = await params;
  const a = await auth.db.metaAccount.findFirst({ where: { id } });
  if (!a) throw notFound('Account');
  await auth.db.$transaction(async (tx) => {
    await tx.metaAccount.delete({ where: { id } });
    await logAudit(tx, auth, request, { action: 'DELETE', entity: 'MetaAccount', entityId: id, summary: `Disconnected ${a.name}` });
  });
  return ok({ id });
});
