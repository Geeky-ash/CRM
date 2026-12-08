import { notFound, ok, route } from '@/lib/api';
import { requirePermission } from '@/lib/auth';

type Ctx = { params: Promise<{ id: string }> };

/** Revokes an open invitation. */
export const DELETE = route<Ctx>(async (_request, { params }) => {
  const { db } = await requirePermission('users.manage');
  const { id } = await params;
  const { count } = await db.invitation.deleteMany({ where: { id, acceptedAt: null } });
  if (!count) throw notFound('Invitation');
  return ok(null);
});
