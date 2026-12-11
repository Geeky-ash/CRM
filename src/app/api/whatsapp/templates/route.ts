import { HttpError, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { logAudit } from '@/lib/page';
import { TemplateSchema } from './schema';

/** POST /api/whatsapp/templates — register an approved template so automations and broadcasts can use it. */
export const POST = route(async (request) => {
  const auth = await requireModuleApi('/assistant', 'assistant.manage');
  const input = await parseBody(request, TemplateSchema);
  if (await auth.db.whatsAppTemplate.findFirst({ where: { name: input.name, language: input.language } })) throw new HttpError(409, 'This template is already added.', { name: ['Already added'] });
  const t = await auth.db.$transaction(async (tx) => {
    const created = await tx.whatsAppTemplate.create({ data: { ...input, organizationId: auth.org.id } });
    await logAudit(tx, auth, request, { action: 'CREATE', entity: 'WhatsAppTemplate', entityId: created.id, summary: `Template ${created.name}` });
    return created;
  });
  return ok(t, 201);
});
