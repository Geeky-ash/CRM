import type { Prisma, Role } from '@prisma/client';
import { forbidden } from '@/lib/api';
import { hasPermission } from '@/lib/permissions';

type Viewer = { user: { id: string }; role: Role };

/**
 * Prisma filter for the leads a member may see or change, on top of the company scope that
 * `auth.db` already applies. Throws 403 for roles with no lead access.
 */
export function leadScopeFor(viewer: Viewer): Prisma.LeadWhereInput {
  if (hasPermission(viewer.role, 'leads.view.all')) return {};
  if (hasPermission(viewer.role, 'leads.view.own')) return { assignedToId: viewer.user.id };
  throw forbidden();
}
