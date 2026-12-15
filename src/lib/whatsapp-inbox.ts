import { assistantReply, type Turn } from '@/lib/assistant';
import { db } from '@/lib/db';
import { intakeLead } from '@/lib/leads/intake';
import { sendWhatsApp } from '@/lib/meta';
import { notify } from '@/lib/notify';
import { getSetting } from '@/lib/settings';

/** The company a WhatsApp business number belongs to (its id is saved in the company's settings). */
export async function orgForPhoneNumberId(phoneNumberId: string) {
  const s = await db.setting.findFirst({ where: { key: 'whatsapp.phoneNumberId', value: { equals: phoneNumberId } }, select: { organizationId: true } });
  return s?.organizationId ?? null;
}

/**
 * Stores an incoming WhatsApp message on its lead (creating the lead if new) and, unless the
 * company or this conversation paused it, answers with the assistant.
 */
export async function handleInbound(organizationId: string, msg: { from: string; name?: string; text: string; id: string; phoneNumberId: string }) {
  if (await db.whatsAppMessage.findUnique({ where: { waMessageId: msg.id } })) return; // Meta retries deliveries
  const org = await db.organization.findUnique({ where: { id: organizationId }, select: { id: true, name: true, currency: true, country: true, status: true } });
  if (!org || org.status !== 'ACTIVE') return;

  const { lead } = await intakeLead(db, org.id, {
    name: msg.name || `Visitor ${msg.from.slice(-4)}`,
    phone: `+${msg.from}`,
    waId: msg.from,
    source: 'WHATSAPP',
    note: 'Started a WhatsApp conversation.',
  });
  const stop = /^\s*(stop|unsubscribe)\s*$/i.test(msg.text);
  await db.$transaction([
    db.whatsAppMessage.create({ data: { organizationId: org.id, leadId: lead.id, direction: 'IN', body: msg.text, waMessageId: msg.id } }),
    db.lead.update({ where: { id: lead.id }, data: { lastInboundAt: new Date(), ...(stop ? { whatsappOptOut: true } : {}) } }),
  ]);
  if (stop) return;
  if (lead.whatsappAiPaused || lead.whatsappOptOut || !(await getSetting(db, org.id, 'assistant.whatsappAutoReply'))) {
    await notify(db, org.id, [lead.assignedToId], { title: `WhatsApp from ${lead.name}`, body: msg.text.slice(0, 140), link: `/assistant/whatsapp?lead=${lead.id}` });
    return;
  }

  const recent = await db.whatsAppMessage.findMany({ where: { leadId: lead.id }, orderBy: { createdAt: 'desc' }, take: 20 });
  const history: Turn[] = recent.reverse().map((m) => ({ role: m.direction === 'IN' ? 'visitor' : m.sentById ? 'agent' : 'assistant', text: m.body, at: m.createdAt.toISOString() }));
  // The chat comes from their WhatsApp number, so the assistant must not ask for it.
  const reply = await assistantReply(db, org, history, 'whatsapp', {
    name: /^Visitor \d{4}$/.test(lead.name) ? undefined : lead.name,
    phone: lead.phone || `+${msg.from}`,
    email: lead.email || undefined,
  });
  const sent = await sendWhatsApp(msg.phoneNumberId, msg.from, reply.text);
  await db.whatsAppMessage.create({
    data: { organizationId: org.id, leadId: lead.id, direction: 'OUT', body: reply.text, waMessageId: sent.ok ? sent.id || null : null, status: sent.ok ? 'sent' : 'failed', error: sent.ok ? null : sent.error },
  });
  if (reply.needsHuman) {
    await db.lead.update({ where: { id: lead.id }, data: { whatsappAiPaused: true } });
    await notify(db, org.id, [lead.assignedToId], { type: 'WARNING', title: `${lead.name} wants a person on WhatsApp`, body: msg.text.slice(0, 140), link: `/assistant/whatsapp?lead=${lead.id}` });
  }
}
