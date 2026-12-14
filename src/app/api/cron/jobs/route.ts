import { createHash, timingSafeEqual } from 'node:crypto';
import { runDueJobs } from '@/worker/queue';

export const dynamic = 'force-dynamic';
// Vercel stops a function after this many seconds; the run stops starting new batches well before.
export const maxDuration = 60;
const BUDGET_MS = 40_000;

function authorized(request: Request, secret: string): boolean {
  const header = request.headers.get('authorization') ?? '';
  const given = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  // Hash both sides so the comparison takes the same time whatever the lengths.
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(secret).digest();
  return given.length > 0 && timingSafeEqual(a, b);
}

/**
 * GET or POST /api/cron/jobs — runs the background jobs that are due (reminders, overdue marking,
 * WhatsApp automations, ad sync). For hosts without an always-on worker: call it every 5-15 minutes
 * with `Authorization: Bearer <CRON_SECRET>` (Vercel Cron sends this header by itself).
 * Without CRON_SECRET set, the endpoint is switched off.
 */
async function handle(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return Response.json({ ok: false, error: 'Scheduled jobs are not set up: set CRON_SECRET.' }, { status: 503 });
  if (!authorized(request, secret)) return Response.json({ ok: false, error: 'Not allowed.' }, { status: 401 });
  try {
    const result = await runDueJobs(BUDGET_MS);
    return Response.json({ ok: true, data: result });
  } catch (error) {
    console.error('[cron] run failed:', error);
    return Response.json({ ok: false, error: 'The job run failed; see the server logs.' }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
