import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { clientIp, HttpError, ok, parseBody, route } from '@/lib/api';
import { assistantReply, extractContact, type Turn } from '@/lib/assistant';
import { db } from '@/lib/db';
import { today } from '@/lib/dates';
import { intakeLead } from '@/lib/leads/intake';
import { isModuleEnabled } from '@/lib/modules';
import { adminIds, notify } from '@/lib/notify';
import { rateLimit } from '@/lib/rate-limit';
import { getSetting } from '@/lib/settings';

type Ctx = { params: Promise<{ slug: string }> };
const MAX_PER_CONVERSATION = 40;

const Schema = z.object({
  inquiryId: z.string().uuid().optional(),
  message: z.string().trim().min(1).max(1000),
});

/** POST /api/public/chat/:slug — a website visitor's message; returns the assistant's reply. */
export const POST = route<Ctx>(async (request, { params }) => {
  const { slug } = await params;
  const ip = clientIp(request) ?? 'unknown';
  if (!(await rateLimit(`webchat:${ip}`, 20, 60_000))) throw new HttpError(429, 'You are sending messages too fast. Please wait a minute.');
  const input = await parseBody(request, Schema);
  const org = await db.organization.findUnique({ where: { slug }, select: { id: true, name: true, currency: true, country: true, timezone: true, status: true, plan: true, enabledModules: true } });
  if (!org || org.status !== 'ACTIVE' || !isModuleEnabled(org, 'assistant') || !(await getSetting(db, org.id, 'assistant.websiteChat'))) throw new HttpError(404, 'Chat is not available.');

  let inquiry = input.inquiryId ? await db.chatInquiry.findFirst({ where: { id: input.inquiryId, organizationId: org.id } }) : null;
  if (!inquiry) {
    const started = await db.chatInquiry.count({ where: { organizationId: org.id, createdAt: { gte: today(org.timezone) } } });
    if (started >= Number(await getSetting(db, org.id, 'chat.dailyLimit'))) throw new HttpError(429, 'Chat is busy right now. Please try again later.');
    inquiry = await db.chatInquiry.create({ data: { organizationId: org.id } });
  }
  if (inquiry.visitorMessages >= MAX_PER_CONVERSATION) {
    return ok({ inquiryId: inquiry.id, reply: 'Thanks for chatting! Please leave your phone number or email and our team will continue from here.' });
  }

  const now = new Date().toISOString();
  const transcript = [...((inquiry.transcript as unknown as Turn[]) ?? []), { role: 'visitor' as const, text: input.message, at: now }];
  const reply = await assistantReply(db, org, transcript, 'website');
  transcript.push({ role: 'assistant', text: reply.text, at: new Date().toISOString() });

  const contact = extractContact(transcript);
  let leadId = inquiry.leadId;
  if (!leadId && (contact.phone || contact.email)) {
    const firstAsk = transcript.filter((t) => t.role === 'visitor').map((t) => t.text).join('\n').slice(0, 2000);
    const { lead } = await intakeLead(db, org.id, {
      name: contact.name || `Visitor ${(contact.phone ?? contact.email ?? '').slice(-4)}`,
      phone: contact.phone,
      email: contact.email,
      source: 'WEBSITE_CHAT',
      requirements: firstAsk,
      note: 'Left contact details in the website chat.',
    });
    leadId = lead.id;
  }
  const needsHuman = inquiry.needsHuman || reply.needsHuman;
  await db.chatInquiry.update({
    where: { id: inquiry.id },
    data: { transcript: transcript as unknown as Prisma.InputJsonValue, details: contact as Prisma.InputJsonObject, visitorMessages: { increment: 1 }, needsHuman, leadId },
  });
  if (reply.needsHuman && !inquiry.needsHuman) {
    const owner = leadId ? (await db.lead.findUnique({ where: { id: leadId }, select: { assignedToId: true } }))?.assignedToId : null;
    await notify(db, org.id, owner ? [owner] : await adminIds(db, org.id), { type: 'WARNING', title: 'A website visitor wants a person', body: input.message.slice(0, 140), link: '/assistant?tab=website' });
  }
  return ok({ inquiryId: inquiry.id, reply: reply.text });
});
