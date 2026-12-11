import { notFound, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { logAudit } from '@/lib/page';
import { CatalogSchema } from '../schema';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/finance', 'finance.manage');
  const { id } = await params;
  const input = await parseBody(request, CatalogSchema.partial());
  if (!(await auth.db.catalogItem.findFirst({ where: { id } }))) throw notFound('Item');
  return ok(await auth.db.catalogItem.update({ where: { id }, data: input }));
});

export const DELETE = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/finance', 'finance.manage');
  const { id } = await params;
  const item = await auth.db.catalogItem.findFirst({ where: { id } });
  if (!item) throw notFound('Item');
  await auth.db.$transaction(async (tx) => {
    await tx.catalogItem.delete({ where: { id } });
    await logAudit(tx, auth, request, { action: 'DELETE', entity: 'CatalogItem', entityId: id, summary: `Removed ${item.name}` });
  });
  return ok({ id });
});
