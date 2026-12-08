import type { Job } from '@prisma/client';
import { db } from '../lib/db';
import { todayIst } from '../lib/dates';
import { scheduleJob, type JobType } from '../lib/jobs';
import { notify } from '../lib/notify';

type Handler = (payload: Record<string, unknown>, job: Job) => Promise<void>;

const SWEEP_EVERY_MS = 60 * 60_000; // hourly

export const handlers: Record<JobType, Handler> = {
  /** Reminds the assignee shortly before a follow-up is due, unless it was done or cancelled. */
  'followup.reminder': async (payload) => {
    const followUp = await db.followUp.findUnique({
      where: { id: String(payload.followUpId) },
      include: { lead: { select: { id: true, name: true } } },
    });
    if (!followUp || followUp.status !== 'PENDING') return;
    await notify(db, [followUp.assignedToId], {
      type: 'WARNING',
      title: 'Follow-up due',
      body: `${followUp.lead.name}${followUp.notes ? `: ${followUp.notes}` : ''}`,
      link: `/leads/${followUp.lead.id}`,
    });
    // TODO: also queue email/WhatsApp delivery once those integrations exist.
  },

  /** Alerts owners of tasks past their due date (once per task per day) and their project manager. */
  'task.overdue-sweep': async (_payload, job) => {
    const today = todayIst();
    const overdue = await db.task.findMany({
      where: { status: { not: 'COMPLETED' }, dueDate: { lt: today } },
      include: { project: { select: { title: true, managerId: true } } },
      take: 500,
    });
    for (const task of overdue) {
      const key = `task-overdue:${task.id}:${today.toISOString().slice(0, 10)}`;
      const already = await db.job.findUnique({ where: { dedupeKey: key } });
      if (already) continue;
      // A DONE row with a dedupe key records that this alert was sent today.
      await db.job.create({ data: { type: 'marker.task-overdue', dedupeKey: key, status: 'DONE', payload: { taskId: task.id } } });
      await notify(db, [task.assignedToId, task.project.managerId], {
        type: 'WARNING',
        title: 'Task overdue',
        body: `${task.title} (${task.project.title})`,
        link: `/projects/${task.projectId}`,
      });
    }
    await scheduleJob(db, { type: 'task.overdue-sweep', runAt: new Date(Date.now() + SWEEP_EVERY_MS), dedupeKey: job.dedupeKey ?? undefined });
  },

  /** Marks unpaid invoices past due as OVERDUE. Reminder emails/WhatsApp come with those integrations. */
  'invoice.overdue-sweep': async (_payload, job) => {
    await db.invoice.updateMany({
      where: { status: { in: ['SENT', 'PARTIALLY_PAID'] }, dueDate: { lt: todayIst() } },
      data: { status: 'OVERDUE' },
    });
    // TODO: per the "invoice.reminderDays" setting, queue client reminders that stop once paid.
    await scheduleJob(db, { type: 'invoice.overdue-sweep', runAt: new Date(Date.now() + SWEEP_EVERY_MS), dedupeKey: job.dedupeKey ?? undefined });
  },
};
