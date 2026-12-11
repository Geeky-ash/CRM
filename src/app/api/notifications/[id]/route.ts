import { ok, route } from '@/lib/api';
import { requireAuth } from '@/lib/auth';

type Ctx = { params: Promise<{ id: string }> };

/** PATCH — mark one notification read. */
export const PATCH = route<Ctx>(async (_request, { params }) => {
  const { db, user } = await requireAuth();
  const { id } = await params;
  await db.notification.updateMany({ where: { id, userId: user.id, readAt: null }, data: { readAt: new Date() } });
  return ok({ id });
});
