import { ok, route } from '@/lib/api';
import { requireAuth } from '@/lib/auth';
import { db } from '@/lib/db';
import { ROLE_PERMISSIONS } from '@/lib/permissions';

export const GET = route(async () => {
  const { user, role, designation, org } = await requireAuth();
  const companies = await db.membership.findMany({
    where: { userId: user.id, status: 'ACTIVE' },
    select: { organization: { select: { id: true, name: true } }, role: true },
  });
  return ok({
    user,
    role,
    designation,
    permissions: ROLE_PERMISSIONS[role],
    organization: org,
    companies: companies.map((c) => ({ ...c.organization, role: c.role })),
  });
});
