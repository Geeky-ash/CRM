/**
 * Background worker: `npm run worker`. Runs as its own process/container next to the web app.
 * Claims due jobs with FOR UPDATE SKIP LOCKED, so several workers can run without double work.
 * Failed jobs retry with exponential backoff until maxAttempts.
 */
import type { Job } from '@prisma/client';
import { db } from '../lib/db';
import { scheduleJob, type JobType } from '../lib/jobs';
import { handlers } from './handlers';

const POLL_MS = Number(process.env.WORKER_POLL_MS || 5000);
const BATCH = 10;
const STALE_LOCK_MS = 10 * 60_000;

/**
 * Prisma stores DateTime as UTC in "timestamp without time zone" columns, so compare against UTC
 * explicitly: a bare now() would follow the database's TimeZone setting and fire jobs early or late.
 */
async function claimJobs(): Promise<Job[]> {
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

/** Jobs left RUNNING by a crashed worker go back to the queue. */
async function releaseStaleLocks() {
  await db.job.updateMany({
    where: { status: 'RUNNING', lockedAt: { lt: new Date(Date.now() - STALE_LOCK_MS) } },
    data: { status: 'PENDING', lockedAt: null },
  });
}

async function runJob(job: Job) {
  const handler = handlers[job.type as JobType];
  try {
    if (!handler) throw new Error(`No handler for job type "${job.type}"`);
    await handler(job.payload as Record<string, unknown>, job);
    // Only if still RUNNING: a recurring handler may have already re-queued this row for its next run.
    await db.job.updateMany({ where: { id: job.id, status: 'RUNNING' }, data: { status: 'DONE', lockedAt: null, lastError: null } });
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
    console.error(`[worker] ${job.type} ${job.id} failed (attempt ${job.attempts}): ${message}`);
  }
}

/** Recurring sweeps keep exactly one pending row each, thanks to their dedupe keys. */
async function ensureRecurring() {
  const every = (minutes: number) => new Date(Date.now() + minutes * 60_000);
  for (const type of ['task.overdue-sweep', 'invoice.overdue-sweep', 'meta.sync'] as const) {
    const pending = await db.job.findFirst({ where: { dedupeKey: `recurring:${type}`, status: { in: ['PENDING', 'RUNNING'] } } });
    if (!pending) await scheduleJob(db, { organizationId: null, type, runAt: every(0), dedupeKey: `recurring:${type}` });
  }
}

let stopping = false;

async function main() {
  console.log(`[worker] started, polling every ${POLL_MS} ms`);
  let ticks = 0;
  while (!stopping) {
    try {
      if (ticks % 12 === 0) {
        await releaseStaleLocks();
        await ensureRecurring();
      }
      const jobs = await claimJobs();
      for (const job of jobs) await runJob(job);
      ticks += 1;
      if (jobs.length === BATCH) continue; // more waiting: go again immediately
    } catch (error) {
      console.error('[worker] loop error:', error);
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  await db.$disconnect();
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    console.log(`[worker] ${signal} received, finishing current batch`);
    stopping = true;
  });
}

main();
