/**
 * WhatsApp automation: "when X happens, send template Y". Events queue a `whatsapp.send` job
 * (deduplicated per rule and record, so nothing is sent twice); the worker resolves the template's
 * variables at send time and records every message, delivered or not.
 */
import type { AutomationTrigger, Prisma } from '@prisma/client';
import type { Db } from '@/lib/db';
import { formatDate } from '@/lib/dates';
import { formatMoney, localeFor } from '@/lib/format';
import { scheduleJob } from '@/lib/jobs';
import { sendWhatsAppTemplate } from '@/lib/meta';
import { getSetting } from '@/lib/settings';

export const TRIGGERS: { value: AutomationTrigger; label: string; hint: string }[] = [
  { value: 'LEAD_CREATED', label: 'New lead arrives', hint: 'Welcome message to the lead (any source).' },
  { value: 'LEAD_STAGE_CHANGED', label: 'Lead moves to a stage', hint: 'Pick the stage; e.g. send a brochure on "Qualified".' },
  { value: 'FOLLOW_UP_DUE', label: 'Follow-up is due', hint: 'Reminder to the lead before a scheduled call or visit.' },
  { value: 'INVOICE_ISSUED', label: 'Invoice issued', hint: 'Sends the amount and due date to the client.' },
  { value: 'INVOICE_OVERDUE', label: 'Invoice overdue', hint: 'On the reminder days set for invoices.' },
  { value: 'PAYMENT_RECEIVED', label: 'Payment received', hint: 'Thank-you with the receipt number.' },
  { value: 'MILESTONE_DELIVERED', label: 'Milestone delivered', hint: 'Tells the client a milestone is ready for review.' },
];

/** What a template's {{1}}, {{2}}... can be filled with. */
export const VARIABLES: { key: string; label: string }[] = [
  { key: 'contact.name', label: 'Contact name' },
  { key: 'contact.firstName', label: 'Contact first name' },
  { key: 'company.name', label: 'Your company name' },
  { key: 'lead.stage', label: 'Lead stage' },
  { key: 'owner.name', label: 'Assigned sales person' },
  { key: 'followup.when', label: 'Follow-up date and time' },
  { key: 'invoice.number', label: 'Invoice number' },
  { key: 'invoice.total', label: 'Invoice total' },
  { key: 'invoice.balance', label: 'Invoice balance due' },
  { key: 'invoice.dueDate', label: 'Invoice due date' },
  { key: 'payment.amount', label: 'Payment amount' },
  { key: 'payment.receipt', label: 'Receipt number' },
  { key: 'project.title', label: 'Project title' },
  { key: 'milestone.title', label: 'Milestone title' },
  { key: 'portal.link', label: 'Client portal link' },
];

export interface AutomationContext {
  leadId?: string;
  clientId?: string;
  stageId?: string;
  followUpId?: string;
  invoiceId?: string;
  paymentId?: string;
  milestoneId?: string;
  /** Distinguishes repeat events on the same record, e.g. the days-overdue of a reminder. */
  occurrence?: string | number;
}

/** Queues the active automations for this event. Safe to call inside a transaction. */
export async function fireAutomation(db: Db, organizationId: string, trigger: AutomationTrigger, ctx: AutomationContext) {
  const rules = await db.whatsAppAutomation.findMany({ where: { organizationId, trigger, active: true, template: { active: true } } });
  for (const rule of rules) {
    if (trigger === 'LEAD_STAGE_CHANGED' && rule.stageId && rule.stageId !== ctx.stageId) continue;
    const record = ctx.paymentId ?? ctx.invoiceId ?? ctx.milestoneId ?? ctx.followUpId ?? ctx.leadId ?? ctx.clientId;
    if (!record) continue;
    await scheduleJob(db, {
      organizationId,
      type: 'whatsapp.send',
      payload: { automationId: rule.id, ...ctx } as Prisma.InputJsonObject,
      runAt: new Date(Date.now() + rule.delayMinutes * 60_000),
      dedupeKey: `wa:${rule.id}:${record}${ctx.stageId && trigger === 'LEAD_STAGE_CHANGED' ? `:${ctx.stageId}` : ''}${ctx.occurrence !== undefined ? `:${ctx.occurrence}` : ''}`,
      maxAttempts: 3,
    });
  }
}

/** Resolves recipient and variables, sends, and logs. Returns false when the send failed. */
export async function deliverTemplate(
  db: Db,
  organizationId: string,
  templateId: string,
  ctx: AutomationContext,
  meta: { automationId?: string; broadcastId?: string; sentById?: string }
) {
  const [org, template] = await Promise.all([
    db.organization.findUnique({ where: { id: organizationId }, select: { id: true, name: true, currency: true, country: true, timezone: true, status: true } }),
    db.whatsAppTemplate.findFirst({ where: { id: templateId, organizationId } }),
  ]);
  if (!org || org.status !== 'ACTIVE' || !template || !template.active) return true;

  const [invoice, payment, milestone, followUp] = await Promise.all([
    ctx.invoiceId ? db.invoice.findFirst({ where: { id: ctx.invoiceId, organizationId }, include: { project: { select: { title: true } } } }) : null,
    ctx.paymentId ? db.payment.findFirst({ where: { id: ctx.paymentId, organizationId } }) : null,
    ctx.milestoneId ? db.milestone.findFirst({ where: { id: ctx.milestoneId, organizationId }, include: { project: { select: { title: true, clientId: true } } } }) : null,
    ctx.followUpId ? db.followUp.findFirst({ where: { id: ctx.followUpId, organizationId } }) : null,
  ]);
  const leadId = ctx.leadId ?? followUp?.leadId;
  const clientId = ctx.clientId ?? invoice?.clientId ?? milestone?.project.clientId;
  const lead = leadId ? await db.lead.findFirst({ where: { id: leadId, organizationId }, include: { stage: { select: { name: true } }, assignedTo: { select: { name: true } } } }) : null;
  const client = !lead && clientId ? await db.client.findFirst({ where: { id: clientId, organizationId } }) : null;
  if (followUp && followUp.status !== 'PENDING') return true; // done or cancelled meanwhile
  if (lead?.whatsappOptOut) return true;

  const phone = lead ? (lead.waId ?? lead.phone) : client?.phone;
  const name = lead?.name ?? client?.contactName ?? client?.companyName ?? '';
  const money = (v: { toString(): string } | null | undefined) => formatMoney(v ?? 0, org.currency, org.country);
  const locale = localeFor(org.country);
  const values: Record<string, string> = {
    'contact.name': name,
    'contact.firstName': name.split(' ')[0] ?? '',
    'company.name': org.name,
    'lead.stage': lead?.stage.name ?? '',
    'owner.name': lead?.assignedTo?.name ?? org.name,
    'followup.when': followUp ? new Intl.DateTimeFormat(locale, { timeZone: org.timezone, dateStyle: 'medium', timeStyle: 'short' }).format(followUp.dueAt) : '',
    'invoice.number': invoice?.number ?? '',
    'invoice.total': invoice ? money(invoice.total) : '',
    'invoice.balance': invoice ? money(invoice.total.sub(invoice.amountPaid)) : '',
    'invoice.dueDate': invoice ? formatDate(invoice.dueDate, 'UTC', locale) : '',
    'payment.amount': payment ? money(payment.amount) : '',
    'payment.receipt': payment?.receiptNo ?? '',
    'project.title': milestone?.project.title ?? invoice?.project?.title ?? '',
    'milestone.title': milestone?.title ?? '',
    'portal.link': `${(process.env.APP_URL ?? '').replace(/\/$/, '')}/portal`,
  };
  const params = template.variables.map((k) => values[k] ?? '');
  const body = template.body.replace(/\{\{(\d+)\}\}/g, (_, n) => params[Number(n) - 1] ?? '');

  const sent = phone
    ? await sendWhatsAppTemplate(String(await getSetting(db, org.id, 'whatsapp.phoneNumberId')), phone, template, params)
    : ({ ok: false, error: 'No phone number on record.' } as const);
  await db.whatsAppMessage.create({
    data: {
      organizationId: org.id,
      leadId: lead?.id ?? null,
      clientId: lead ? null : (client?.id ?? null),
      toPhone: phone ?? null,
      direction: 'OUT',
      body,
      templateId: template.id,
      automationId: meta.automationId ?? null,
      broadcastId: meta.broadcastId ?? null,
      sentById: meta.sentById ?? null,
      waMessageId: sent.ok ? sent.id || null : null,
      status: sent.ok ? 'sent' : 'failed',
      error: sent.ok ? null : sent.error,
    },
  });
  if (meta.automationId && sent.ok) await db.whatsAppAutomation.update({ where: { id: meta.automationId }, data: { sentCount: { increment: 1 } } });
  if (meta.broadcastId) await db.whatsAppBroadcast.update({ where: { id: meta.broadcastId }, data: sent.ok ? { sent: { increment: 1 } } : { failed: { increment: 1 } } });
  return sent.ok;
}
