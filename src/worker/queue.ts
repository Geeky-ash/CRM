/**
 * The job queue, shared by the always-on worker (`npm run worker`) and the scheduled endpoint
 * (`/api/cron/jobs`) used on hosts that cannot keep a process running, such as Vercel.
 * Jobs are claimed with FOR UPDATE SKIP LOCKED, so any number of runners can work at once
 * without doing a job twice. Failed jobs retry with exponential backoff until maxAttempts.
 */
import type { Job } from '@prisma/client';
import { db } from '../lib/db';
import { scheduleJob, type JobType } from '../lib/jobs';
import { handlers } from './handlers';

export const BATCH = 10;
const STALE_LOCK_MS = 10 * 60_000;

/**
 * Prisma stores DateTime as UTC in "timestamp without time zone" columns, so compare against UTC
 * explicitly: a bare now() would follow the database's TimeZone setting and fire jobs early or late.
 */
export async function claimJobs(): Promise<Job[]> {
  return db.$queryRaw<Job[]>`
    UPDATE "Job" SET "status" = 'RUNNING', "lockedAt" = (now() AT TIME ZONE 'UTC'), "attempts" = "attempts" + 1, "updatedAt" = (now() AT TIME ZONE 'UTC')
    WHERE "id" IN (
      SELECT "id" FROM "Job"
      WHERE "status" = 'PENDING' AND "runAt" <= (now() AT TIME ZONE 'UTC')
      ORDER BY "runAt"
      LIMIT ${BATCH}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING *`;
}

/** Jobs left RUNNING by a crashed runner go back to the queue. */
export async function releaseStaleLocks() {
  await db.job.updateMany({
    where: { status: 'RUNNING', lockedAt: { lt: new Date(Date.now() - STALE_LOCK_MS) } },
    data: { status: 'PENDING', lockedAt: null },
  });
}

/** Runs one claimed job; returns false if it failed (it is then retried later or given up on). */
export async function runJob(job: Job): Promise<boolean> {
  const handler = handlers[job.type as JobType];
  try {
    if (!handler) throw new Error(`No handler for job type "${job.type}"`);
    await handler(job.payload as Record<string, unknown>, job);
    // Only if still RUNNING: a recurring handler may have already re-queued this row for its next run.
    await db.job.updateMany({ where: { id: job.id, status: 'RUNNING' }, data: { status: 'DONE', lockedAt: null, lastError: null } });
    return true;
  } catch (error) {
    const message = String((error as Error)?.message || error).slice(0, 2000);
    const giveUp = job.attempts >= job.maxAttempts;
    await db.job.update({
      where: { id: job.id },
      data: {
        status: giveUp ? 'FAILED' : 'PENDING',
        lockedAt: null,
        lastError: message,
        runAt: new Date(Date.now() + Math.min(60, 2 ** job.attempts) * 60_000),
      },
    });
    console.error(`[jobs] ${job.type} ${job.id} failed (attempt ${job.attempts}): ${message}`);
    return false;
  }
}

/** Recurring sweeps keep exactly one pending row each, thanks to their dedupe keys. */
export async function ensureRecurring() {
  for (const type of ['task.overdue-sweep', 'invoice.overdue-sweep', 'meta.sync'] as const) {
    const pending = await db.job.findFirst({ where: { dedupeKey: `recurring:${type}`, status: { in: ['PENDING', 'RUNNING'] } } });
    if (!pending) await scheduleJob(db, { organizationId: null, type, runAt: new Date(), dedupeKey: `recurring:${type}` });
  }
}

/**
 * One pass for a scheduled call: tidy up, then run due jobs in batches until none are left or the
 * time budget is spent (whatever is left waits for the next call).
 */
export async function runDueJobs(budgetMs: number): Promise<{ ran: number; failed: number; more: boolean }> {
  const deadline = Date.now() + budgetMs;
  await releaseStaleLocks();
  await ensureRecurring();
  let ran = 0;
  let failed = 0;
  while (Date.now() < deadline) {
    const jobs = await claimJobs();
    for (const job of jobs) {
      if (await runJob(job)) ran += 1;
      else failed += 1;
    }
    if (jobs.length < BATCH) return { ran, failed, more: false };
  }
  return { ran, failed, more: true };
}
