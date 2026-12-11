import { z } from 'zod';
import { HttpError, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { db as rootDb } from '@/lib/db';
import { logAudit } from '@/lib/page';
import { optionalText } from '@/lib/validators';

const Schema = z.object({
  'assistant.websiteChat': z.boolean().optional(),
  'assistant.whatsappAutoReply': z.boolean().optional(),
  'assistant.greeting': z.string().trim().min(1).max(300).optional(),
  'assistant.instructions': optionalText(4000),
  'whatsapp.phoneNumberId': z.preprocess((v) => (typeof v === 'string' ? v.trim() : v), z.string().regex(/^\d*$/, 'Digits only').max(30).optional()),
});

/** PATCH /api/assistant/settings — chat widget, auto-replies, assistant notes and WhatsApp number. */
export const PATCH = route(async (request) => {
  const auth = await requireModuleApi('/assistant', 'assistant.manage');
  const input = await parseBody(request, Schema);
  const phone = input['whatsapp.phoneNumberId'];
  if (phone) {
    const taken = await rootDb.setting.findFirst({ where: { key: 'whatsapp.phoneNumberId', value: { equals: phone }, organizationId: { not: auth.org.id } } });
    if (taken) throw new HttpError(409, 'That WhatsApp number is connected to another company.', { 'whatsapp.phoneNumberId': ['Already connected elsewhere'] });
  }
  const entries = Object.entries(input).filter(([, v]) => v !== undefined);
  await auth.db.$transaction(async (tx) => {
    for (const [key, value] of entries) {
      await tx.setting.upsert({ where: { organizationId_key: { organizationId: auth.org.id, key } }, create: { organizationId: auth.org.id, key, value: value as never }, update: { value: value as never } });
    }
    await logAudit(tx, auth, request, { action: 'UPDATE', entity: 'Setting', summary: `Assistant settings: ${entries.map(([k]) => k).join(', ')}` });
  });
  return ok({ saved: entries.length });
});
