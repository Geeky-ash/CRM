import { z } from 'zod';
import { HttpError, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { leadScopeFor } from '@/lib/leads/access';
import { deliverTemplate } from '@/lib/wa-automation';

/** POST { leadId | clientId, templateId } — send an approved template now (works outside the 24-hour window). */
export const POST = route(async (request) => {
  const auth = await requireModuleApi('/assistant', 'whatsapp.use');
  const { db, org, user } = auth;
  const input = await parseBody(request, z.object({ leadId: z.string().uuid().optional(), clientId: z.string().uuid().optional(), templateId: z.string().uuid('Pick a template') }));
  if (!input.leadId && !input.clientId) throw new HttpError(400, 'Who should get it?');
  if (input.leadId && !(await db.lead.findFirst({ where: { id: input.leadId, ...leadScopeFor(auth) } }))) throw new HttpError(404, 'Not found.');
  if (input.clientId && !(await db.client.findFirst({ where: { id: input.clientId } }))) throw new HttpError(404, 'Not found.');
  const delivered = await deliverTemplate(db, org.id, input.templateId, { leadId: input.leadId, clientId: input.clientId }, { sentById: user.id });
  if (!delivered) {
    const last = await db.whatsAppMessage.findFirst({ where: { organizationId: org.id, sentById: user.id }, orderBy: { createdAt: 'desc' } });
    throw new HttpError(502, `Logged but not delivered: ${last?.error ?? 'unknown error'}`);
  }
  return ok({ sent: true });
});
