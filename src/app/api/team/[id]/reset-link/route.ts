import { HttpError, notFound, ok, route } from '@/lib/api';
import { audit } from '@/lib/audit';
import { requirePermission } from '@/lib/auth';
import { db as rootDb } from '@/lib/db';
import { createResetLink } from '@/lib/password-reset';

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/team/:membershipId/reset-link — for when email is not set up: an admin makes a
 * one-hour reset link and hands it over. Only for people whose only company is this one, so an
 * admin can never take over an account that also belongs to another company.
 */
export const POST = route<Ctx>(async (request, { params }) => {
  const auth = await requirePermission('users.manage');
  const { id } = await params;
  const m = await auth.db.membership.findFirst({ where: { id } });
  if (!m) throw notFound('Member');
  if (m.userId === auth.user.id) throw new HttpError(400, 'Change your own password from My account.');
  const elsewhere = await rootDb.membership.count({ where: { userId: m.userId, organizationId: { not: auth.org.id } } });
  if (elsewhere) throw new HttpError(403, 'This person also belongs to another company; they must use "Forgot password" themselves.');
  const url = await createResetLink(rootDb, m.userId);
  await audit(auth.db, { organizationId: auth.org.id, actorId: auth.user.id, action: 'RESET_LINK', entity: 'User', entityId: m.userId, summary: 'Created a password reset link' });
  return ok({ url }, 201);
});
