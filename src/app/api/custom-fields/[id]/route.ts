import { z } from 'zod';
import { clientIp, notFound, ok, parseBody, route } from '@/lib/api';
import { audit } from '@/lib/audit';
import { requirePermission } from '@/lib/auth';

type Ctx = { params: Promise<{ id: string }> };

const Body = z.object({
  label: z.string().trim().min(1).max(60).optional(),
  options: z.array(z.string().trim().min(1).max(60)).max(50).optional(),
  required: z.boolean().optional(),
  showInList: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
});

/** Edit a field. The key and type stay fixed so stored values keep their meaning. */
export const PATCH = route<Ctx>(async (request, { params }) => {
  const auth = await requirePermission('settings.manage');
  const { id } = await params;
  const input = await parseBody(request, Body);
  const field = await auth.db.customFieldDef.update({ where: { id }, data: input });
  return ok(field);
});

/** Archives a field: it disappears from forms, stored values are kept. */
export const DELETE = route<Ctx>(async (request, { params }) => {
  const auth = await requirePermission('settings.manage');
  const { id } = await params;
  const { count } = await auth.db.customFieldDef.updateMany({ where: { id, archived: false }, data: { archived: true } });
  if (!count) throw notFound('Field');
  await audit(auth.db, { organizationId: auth.org.id, actorId: auth.user.id, action: 'DELETE', entity: 'CustomField', entityId: id, summary: 'Archived custom field', ip: clientIp(request) });
  return ok(null);
});
