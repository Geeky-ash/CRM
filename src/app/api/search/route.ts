import { HttpError, ok, route } from '@/lib/api';
import { requireAuth } from '@/lib/auth';
import { rateLimit } from '@/lib/rate-limit';
import { searchAll } from '@/lib/search';

/** GET /api/search?q= — quick search for the header (staff only; clients use their portal). */
export const GET = route(async (request) => {
  const auth = await requireAuth();
  if (auth.role === 'CLIENT') return ok({ hits: [] });
  if (!(await rateLimit(`search:${auth.user.id}`, 120, 60_000))) throw new HttpError(429, 'Slow down a little.');
  const q = new URL(request.url).searchParams.get('q') ?? '';
  return ok({ hits: await searchAll(auth, q.slice(0, 100)) });
});
