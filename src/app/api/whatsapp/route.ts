import { z } from 'zod';
import { HttpError, notFound, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { leadScopeFor } from '@/lib/leads/access';
import { sendWhatsApp } from '@/lib/meta';
import { getSetting } from '@/lib/settings';

/** POST /api/whatsapp { leadId, body } — a team member replies on WhatsApp (pauses the AI for this chat). */
export const POST = route(async (request) => {
  const auth = await requireModuleApi('/assistant', 'whatsapp.use');
  const { db, org, user } = auth;
  const input = await parseBody(request, z.object({ leadId: z.string().uuid(), body: z.string().trim().min(1).max(4000) }));
  const lead = await db.lead.findFirst({ where: { id: input.leadId, ...leadScopeFor(auth) } });
  if (!lead) throw notFound(org.terms.lead.one);
  if (lead.whatsappOptOut) throw new HttpError(409, 'This contact opted out of WhatsApp messages.');
  const to = lead.waId ?? lead.phone;
  if (!to) throw new HttpError(400, 'This contact has no phone number.');
  if (!lead.lastInboundAt || Date.now() - lead.lastInboundAt.getTime() > 24 * 3600_000) {
    throw new HttpError(409, 'WhatsApp only allows free-text replies within 24 hours of the customer’s last message. Ask them to message you first, or call them.');
  }
  const sent = await sendWhatsApp(String(await getSetting(db, org.id, 'whatsapp.phoneNumberId')), to, input.body);
  const msg = await db.$transaction(async (tx) => {
    const m = await tx.whatsAppMessage.create({
      data: { organizationId: org.id, leadId: lead.id, direction: 'OUT', body: input.body, sentById: user.id, waMessageId: sent.ok ? sent.id || null : null, status: sent.ok ? 'sent' : 'failed', error: sent.ok ? null : sent.error },
    });
    await tx.lead.update({ where: { id: lead.id }, data: { whatsappAiPaused: true } });
    return m;
  });
  if (!sent.ok) throw new HttpError(502, `Saved but not delivered: ${sent.error}`);
  return ok(msg, 201);
});
