import { FieldEntity, FieldType } from '@prisma/client';
import { z } from 'zod';
import { clientIp, HttpError, ok, parseBody, route } from '@/lib/api';
import { audit } from '@/lib/audit';
import { requireAuth, requirePermission } from '@/lib/auth';
import { slugify } from '@/lib/orgs';

const FieldBody = z
  .object({
    entity: z.enum(FieldEntity),
    label: z.string().trim().min(1).max(60),
    type: z.enum(FieldType),
    options: z.array(z.string().trim().min(1).max(60)).max(50).default([]),
    required: z.boolean().default(false),
    showInList: z.boolean().default(false),
  })
  .refine((f) => !['SELECT', 'MULTI_SELECT'].includes(f.type) || f.options.length > 0, {
    message: 'Add at least one option.',
    path: ['options'],
  });

export const GET = route(async (request) => {
  const { db } = await requireAuth();
  const entity = new URL(request.url).searchParams.get('entity');
  const fields = await db.customFieldDef.findMany({
    where: { archived: false, ...(entity ? { entity: z.enum(FieldEntity).parse(entity) } : {}) },
    orderBy: [{ entity: 'asc' }, { sortOrder: 'asc' }],
  });
  return ok(fields);
});

export const POST = route(async (request) => {
  const auth = await requirePermission('settings.manage');
  const { db, org } = auth;
  const input = await parseBody(request, FieldBody);
  const key = slugify(input.label).replace(/-/g, '_');
  if (await db.customFieldDef.findFirst({ where: { entity: input.entity, key } })) {
    throw new HttpError(409, 'A field with this name already exists.');
  }
  const last = await db.customFieldDef.aggregate({ where: { entity: input.entity }, _max: { sortOrder: true } });
  const field = await db.customFieldDef.create({
    data: { ...input, key, organizationId: org.id, sortOrder: (last._max.sortOrder ?? -1) + 1 },
  });
  await audit(db, { organizationId: org.id, actorId: auth.user.id, action: 'CREATE', entity: 'CustomField', entityId: field.id, summary: `Added ${input.entity.toLowerCase()} field “${input.label}”`, ip: clientIp(request) });
  return ok(field, 201);
});
