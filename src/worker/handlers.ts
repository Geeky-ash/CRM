/**
 * Job handlers. The worker serves every company, so it uses the root client and always filters by
 * organization id itself. Platform-wide sweeps (organizationId = null) loop over active companies,
 * each in its own time zone.
 */
import type { Job } from '@prisma/client';
import { db } from '../lib/db';
import { localDateString, today } from '../lib/dates';
import { scheduleJob, type JobType } from '../lib/jobs';
import { notify } from '../lib/notify';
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
    // TODO: also queue email/WhatsApp delivery once those integrations exist.
  },

  /** Alerts owners of tasks past their due date (once per task per day) and their project manager. */
  'task.overdue-sweep': async (_payload, job) => {
    for (const org of await activeCompanies()) {
      const day = today(org.timezone);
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

  /** Marks unpaid invoices past due as OVERDUE. Reminder emails/WhatsApp come with those integrations. */
  'invoice.overdue-sweep': async (_payload, job) => {
    for (const org of await activeCompanies()) {
      await db.invoice.updateMany({
        where: { organizationId: org.id, status: { in: ['SENT', 'PARTIALLY_PAID'] }, dueDate: { lt: today(org.timezone) } },
        data: { status: 'OVERDUE' },
      });
    }
    // TODO: per each company's "invoice.reminderDays" setting, queue client reminders that stop once paid.
    await scheduleJob(db, {
      organizationId: null,
      type: 'invoice.overdue-sweep',
      runAt: new Date(Date.now() + SWEEP_EVERY_MS),
      dedupeKey: job.dedupeKey ?? undefined,
    });
  },
};
