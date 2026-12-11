import { ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { logAudit } from '@/lib/page';
import { CatalogSchema } from './schema';

export const GET = route(async () => {
  const auth = await requireModuleApi('/finance');
  return ok(await auth.db.catalogItem.findMany({ orderBy: { name: 'asc' }, take: 1000 }));
});

export const POST = route(async (request) => {
  const auth = await requireModuleApi('/finance', 'finance.manage');
  const input = await parseBody(request, CatalogSchema);
  const item = await auth.db.$transaction(async (tx) => {
    const c = await tx.catalogItem.create({ data: { ...input, unit: input.unit || 'Nos', openingStock: input.openingStock ?? 0, organizationId: auth.org.id } });
    await logAudit(tx, auth, request, { action: 'CREATE', entity: 'CatalogItem', entityId: c.id, summary: `Catalogue: ${c.name}` });
    return c;
  });
  return ok(item, 201);
});
