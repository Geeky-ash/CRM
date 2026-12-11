import { HttpError, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { logAudit } from '@/lib/page';
import { PackageSchema } from './schema';

/** POST /api/assistant/packages — a service the assistant may describe and quote. */
export const POST = route(async (request) => {
  const auth = await requireModuleApi('/assistant', 'assistant.manage');
  const input = await parseBody(request, PackageSchema);
  if (await auth.db.servicePackage.findFirst({ where: { name: input.name } })) throw new HttpError(409, 'A package with this name exists.', { name: ['Already used'] });
  const p = await auth.db.$transaction(async (tx) => {
    const created = await tx.servicePackage.create({ data: { ...input, price: input.price ?? null, organizationId: auth.org.id } });
    await logAudit(tx, auth, request, { action: 'CREATE', entity: 'ServicePackage', entityId: created.id, summary: `Package ${created.name}` });
    return created;
  });
  return ok(p, 201);
});
