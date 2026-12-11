import { notFound, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { logAudit } from '@/lib/page';
import { PackageSchema } from '../schema';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/assistant', 'assistant.manage');
  const { id } = await params;
  const input = await parseBody(request, PackageSchema.partial());
  if (!(await auth.db.servicePackage.findFirst({ where: { id } }))) throw notFound('Package');
  return ok(await auth.db.servicePackage.update({ where: { id }, data: input }));
});

export const DELETE = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/assistant', 'assistant.manage');
  const { id } = await params;
  const p = await auth.db.servicePackage.findFirst({ where: { id } });
  if (!p) throw notFound('Package');
  await auth.db.$transaction(async (tx) => {
    await tx.servicePackage.delete({ where: { id } });
    await logAudit(tx, auth, request, { action: 'DELETE', entity: 'ServicePackage', entityId: id, summary: `Removed package ${p.name}` });
  });
  return ok({ id });
});
