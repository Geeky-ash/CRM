import { ok, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { scheduleJob } from '@/lib/jobs';

/** POST /api/marketing/sync — queue a campaign sync for this company's Meta accounts now. */
export const POST = route(async () => {
  const auth = await requireModuleApi('/marketing', 'marketing.manage');
  await scheduleJob(auth.db, { organizationId: auth.org.id, type: 'meta.sync', dedupeKey: `meta-sync:${auth.org.id}` });
  return ok({ queued: true });
});
