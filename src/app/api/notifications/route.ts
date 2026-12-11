import { z } from 'zod';
import { ok, parseBody, route } from '@/lib/api';
import { requireAuth } from '@/lib/auth';

/** GET — your latest notifications and unread count (polled by the bell). */
export const GET = route(async () => {
  const { db, user } = await requireAuth();
  const [items, unread] = await Promise.all([
    db.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, type: true, title: true, body: true, link: true, readAt: true, createdAt: true } }),
    db.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);
  return ok({ items, unread });
});

/** POST { all: true } — mark everything read. */
export const POST = route(async (request) => {
  const { db, user } = await requireAuth();
  await parseBody(request, z.object({ all: z.literal(true) }));
  await db.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
  return ok({ done: true });
});
