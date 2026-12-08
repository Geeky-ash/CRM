import { MembershipStatus, Role } from '@prisma/client';
import { z } from 'zod';
import { clientIp, HttpError, notFound, ok, parseBody, route } from '@/lib/api';
import { audit } from '@/lib/audit';
import { requirePermission } from '@/lib/auth';
import { assertSeatAvailable } from '@/lib/invitations';

type Ctx = { params: Promise<{ id: string }> };

const Body = z.object({
  role: z.enum(Role).optional(),
  designation: z.string().trim().max(80).nullable().optional(),
  departmentId: z.string().uuid().nullable().optional(),
  status: z.enum(MembershipStatus).optional(),
});

/** Changes a member's role, title, department or access. A company always keeps one active admin. */
export const PATCH = route<Ctx>(async (request, { params }) => {
  const auth = await requirePermission('users.manage');
  const { db, org } = auth;
  const { id } = await params;
  const input = await parseBody(request, Body);

  const member = await db.membership.findUnique({ where: { id } });
  if (!member) throw notFound('Member');
  if (member.userId === auth.user.id && (input.status === 'DISABLED' || (input.role && input.role !== member.role))) {
    throw new HttpError(400, 'You cannot change your own role or disable yourself.');
  }
  const losesAdmin = member.role === 'ADMIN' && ((input.role && input.role !== 'ADMIN') || input.status === 'DISABLED');
  if (losesAdmin && (await db.membership.count({ where: { role: 'ADMIN', status: 'ACTIVE' } })) <= 1) {
    throw new HttpError(400, 'Your company needs at least one active admin.');
  }
  if (input.status === 'ACTIVE' && member.status === 'DISABLED' && member.role !== 'CLIENT') await assertSeatAvailable(db, org);
  if (input.departmentId && !(await db.department.findUnique({ where: { id: input.departmentId } }))) throw notFound('Department');

  const updated = await db.membership.update({ where: { id }, data: input });
  await audit(db, {
    organizationId: org.id,
    actorId: auth.user.id,
    action: 'UPDATE',
    entity: 'Membership',
    entityId: id,
    summary: 'Updated team member',
    before: { role: member.role, status: member.status },
    after: { role: updated.role, status: updated.status },
    ip: clientIp(request),
  });
  return ok(updated);
});
