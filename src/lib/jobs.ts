/**
 * Durable background jobs stored in Postgres (`Job` table), run by `npm run worker`.
 * Reminders (follow-ups, overdue invoices, overdue tasks) are jobs with a future `runAt`.
 * Use a `dedupeKey` to reschedule or cancel a reminder later, e.g. `followup:<id>`.
 */
import type { Prisma } from '@prisma/client';
import type { Db } from '@/lib/db';

export const JOB_TYPES = ['followup.reminder', 'task.overdue-sweep', 'invoice.overdue-sweep', 'meta.sync', 'whatsapp.send'] as const;
export type JobType = (typeof JOB_TYPES)[number];

export interface ScheduleOptions {
  organizationId: string | null; // null = platform-wide job
  type: JobType;
  payload?: Prisma.InputJsonValue;
  runAt?: Date;
  dedupeKey?: string;
  maxAttempts?: number;
}

export async function scheduleJob(db: Db, opts: ScheduleOptions) {
  const data = {
    organizationId: opts.organizationId,
    type: opts.type,
    payload: opts.payload ?? {},
    runAt: opts.runAt ?? new Date(),
    maxAttempts: opts.maxAttempts ?? 5,
  };
  if (!opts.dedupeKey) return db.job.create({ data });
  return db.job.upsert({
    where: { dedupeKey: opts.dedupeKey },
    create: { ...data, dedupeKey: opts.dedupeKey },
    update: { ...data, status: 'PENDING', attempts: 0, lastError: null, lockedAt: null },
  });
}

export async function cancelJob(db: Db, dedupeKey: string) {
  await db.job.updateMany({ where: { dedupeKey, status: 'PENDING' }, data: { status: 'CANCELLED' } });
}
