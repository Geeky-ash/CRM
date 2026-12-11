/**
 * Job handlers. The worker serves every company, so it uses the root client and always filters by
 * organization id itself. Platform-wide sweeps (organizationId = null) loop over active companies,
 * each in its own time zone.
 */
import type { Job } from '@prisma/client';
import { db } from '../lib/db';
import { localDateString, today } from '../lib/dates';
import { scheduleJob, type JobType } from '../lib/jobs';
import { syncAccount } from '../lib/meta';
import { deliverTemplate, fireAutomation, type AutomationContext } from '../lib/wa-automation';
import { notify } from '../lib/notify';
import { getSetting } from '../lib/settings';
import { termsFor } from '../lib/terminology';

type Handler = (payload: Record<string, unknown>, job: Job) => Promise<void>;

const SWEEP_EVERY_MS = 60 * 60_000; // hourly

function activeCompanies() {
  return db.organization.findMany({ where: { status: 'ACTIVE' }, select: { id: true, timezone: true, terminology: true } });
}

export const handlers: Record<JobType, Handler> = {
  /** Reminds the assignee shortly before a follow-up is due, unless it was done or cancelled. */
  'followup.reminder': async (payload, job) => {
    const followUp = await db.followUp.findUnique({
      where: { id: String(payload.followUpId) },
      include: { lead: { select: { id: true, name: true } } },
    });
    if (!followUp || followUp.status !== 'PENDING') return;
    if (job.organizationId && followUp.organizationId !== job.organizationId) throw new Error('Follow-up belongs to another company');
    await notify(db, followUp.organizationId, [followUp.assignedToId], {
      type: 'WARNING',
      title: 'Follow-up due',
      body: `${followUp.lead.name}${followUp.notes ? `: ${followUp.notes}` : ''}`,
      link: `/leads/${followUp.lead.id}`,
    });
    await fireAutomation(db, followUp.organizationId, 'FOLLOW_UP_DUE', { followUpId: followUp.id, leadId: followUp.lead.id });
  },

  /** Alerts owners of tasks past their due date (once per task per day) and their project manager. */
  'task.overdue-sweep': async (_payload, job) => {
    for (const org of await activeCompanies()) {
      const day = today(org.timezone);
      // Yesterday's (or older) check-ins with no check-out.
      await db.attendanceLog.updateMany({ where: { organizationId: org.id, date: { lt: day }, checkOut: null, exception: { not: 'MISSING_CHECKOUT' } }, data: { exception: 'MISSING_CHECKOUT' } });
      await db.breakLog.updateMany({ where: { organizationId: org.id, endedAt: null, startedAt: { lt: day } }, data: { endedAt: day } });
      const dayKey = localDateString(new Date(), org.timezone);
      const terms = termsFor(org.terminology);
      const overdue = await db.task.findMany({
        where: { organizationId: org.id, status: { not: 'COMPLETED' }, dueDate: { lt: day } },
        include: { project: { select: { title: true, managerId: true } } },
        take: 500,
      });
      for (const task of overdue) {
        const key = `task-overdue:${task.id}:${dayKey}`;
        const already = await db.job.findUnique({ where: { dedupeKey: key } });
        if (already) continue;
        // A DONE row with a dedupe key records that this alert was sent today.
        await db.job.create({
          data: { organizationId: org.id, type: 'marker.task-overdue', dedupeKey: key, status: 'DONE', payload: { taskId: task.id } },
        });
        await notify(db, org.id, [task.assignedToId, task.project.managerId], {
          type: 'WARNING',
          title: `${terms.task.one} overdue`,
          body: `${task.title} (${task.project.title})`,
          link: `/projects/${task.projectId}`,
        });
      }
    }
    await scheduleJob(db, {
      organizationId: null,
      type: 'task.overdue-sweep',
      runAt: new Date(Date.now() + SWEEP_EVERY_MS),
      dedupeKey: job.dedupeKey ?? undefined,
    });
  },

  /**
   * Marks unpaid invoices past due as OVERDUE, then sends reminders on the days after the due date
   * listed in the company's "invoice.reminderDays" setting (to finance staff and the client's
   * portal login). Each reminder is sent once; a paid invoice gets none.
   */
  'invoice.overdue-sweep': async (_payload, job) => {
    for (const org of await activeCompanies()) {
      const day = today(org.timezone);
      await db.invoice.updateMany({
        where: { organizationId: org.id, status: { in: ['SENT', 'PARTIALLY_PAID'] }, dueDate: { lt: day } },
        data: { status: 'OVERDUE' },
      });
      const days = ((await getSetting(db, org.id, 'invoice.reminderDays')) as readonly number[]).map(Number).filter((n) => n > 0);
      if (!days.length) continue;
      const overdue = await db.invoice.findMany({
        where: { organizationId: org.id, status: 'OVERDUE' },
        include: { client: { select: { portalUserId: true } } },
        take: 1000,
      });
      const finance = (await db.membership.findMany({ where: { organizationId: org.id, status: 'ACTIVE', role: { in: ['ADMIN', 'FINANCE'] } }, select: { userId: true } })).map((m) => m.userId);
      for (const inv of overdue) {
        const late = Math.round((day.getTime() - inv.dueDate.getTime()) / 86_400_000);
        if (!days.includes(late)) continue;
        const key = `invoice-reminder:${inv.id}:${late}`;
        if (await db.job.findUnique({ where: { dedupeKey: key } })) continue;
        await db.job.create({ data: { organizationId: org.id, type: 'marker.invoice-reminder', dedupeKey: key, status: 'DONE', payload: { invoiceId: inv.id, late } } });
        const balance = inv.total.sub(inv.amountPaid).toFixed(2);
        await notify(db, org.id, finance, { type: 'WARNING', title: `Invoice ${inv.number} is ${late} day${late === 1 ? '' : 's'} overdue`, body: `${inv.billToName}: ${inv.currency} ${balance} due.`, link: `/finance/invoices/${inv.id}` });
        await fireAutomation(db, org.id, 'INVOICE_OVERDUE', { invoiceId: inv.id, clientId: inv.clientId, occurrence: late });
        await notify(db, org.id, [inv.client.portalUserId], { type: 'WARNING', title: `Payment reminder: ${inv.number}`, body: `${inv.currency} ${balance} was due on ${localDateString(inv.dueDate, 'UTC')}.`, link: '/portal' });
      }
    }
    await scheduleJob(db, {
      organizationId: null,
      type: 'invoice.overdue-sweep',
      runAt: new Date(Date.now() + SWEEP_EVERY_MS),
      dedupeKey: job.dedupeKey ?? undefined,
    });
  },

  /**
   * Pulls campaign spend and results from Meta. With an organization id it syncs that company now;
   * the platform-wide run syncs every company and repeats every six hours.
   */
  'meta.sync': async (_payload, job) => {
    const accounts = await db.metaAccount.findMany({
      where: { ...(job.organizationId ? { organizationId: job.organizationId } : {}), organization: { status: 'ACTIVE' } },
      select: { id: true, organizationId: true, adAccountId: true },
    });
    for (const a of accounts) await syncAccount(db, a);
    if (!job.organizationId) {
      await scheduleJob(db, { organizationId: null, type: 'meta.sync', runAt: new Date(Date.now() + 6 * SWEEP_EVERY_MS), dedupeKey: job.dedupeKey ?? undefined });
    }
  },

  /** One automated or broadcast WhatsApp template message. */
  'whatsapp.send': async (payload, job) => {
    if (!job.organizationId) throw new Error('whatsapp.send needs a company');
    const ctx = payload as AutomationContext & { automationId?: string; broadcastId?: string; templateId?: string; sentById?: string };
    let templateId = ctx.templateId;
    if (ctx.automationId) {
      const rule = await db.whatsAppAutomation.findFirst({ where: { id: ctx.automationId, organizationId: job.organizationId } });
      if (!rule || !rule.active) return; // switched off since it was queued
      templateId = rule.templateId;
    }
    if (!templateId) return;
    await deliverTemplate(db, job.organizationId, templateId, ctx, { automationId: ctx.automationId, broadcastId: ctx.broadcastId, sentById: ctx.sentById });
  },
};
