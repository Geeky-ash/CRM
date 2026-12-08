import { ok, route } from '@/lib/api';
import { requireAuth } from '@/lib/auth';

/** The company's pipelines with their stages in order. */
export const GET = route(async () => {
  const { db } = await requireAuth();
  const pipelines = await db.pipeline.findMany({
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    include: { stages: { orderBy: { sortOrder: 'asc' }, include: { _count: { select: { leads: true } } } } },
  });
  return ok(pipelines);
});
