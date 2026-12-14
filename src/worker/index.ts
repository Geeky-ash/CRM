/**
 * Background worker: `npm run worker`. Runs as its own process/container next to the web app.
 * On hosts that cannot keep a process running (Vercel), call /api/cron/jobs on a schedule instead;
 * both use the same queue (./queue), so they can also run side by side.
 */
import { db } from '../lib/db';
import { BATCH, claimJobs, ensureRecurring, releaseStaleLocks, runJob } from './queue';

const POLL_MS = Number(process.env.WORKER_POLL_MS || 5000);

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
