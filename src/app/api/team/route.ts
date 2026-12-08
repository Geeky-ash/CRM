import { ok, route } from '@/lib/api';
import { requirePermission } from '@/lib/auth';

/** Everyone in the current company (staff and client logins). */
export const GET = route(async () => {
  const { db } = await requirePermission('users.manage', 'leads.assign', 'projects.manage', 'hr.manage');
  const members = await db.membership.findMany({
    orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
    select: {
      id: true,
      role: true,
      designation: true,
      status: true,
      department: { select: { id: true, name: true } },
      user: { select: { id: true, name: true, email: true, lastLoginAt: true } },
    },
  });
  return ok(members);
});
