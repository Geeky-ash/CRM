import type { Prisma, Role } from '@prisma/client';
import { forbidden } from '@/lib/api';
import { hasPermission } from '@/lib/permissions';

type Viewer = { id: string; role: Role };

/** Prisma filter for the leads a user may see or change. Throws 403 for users with no lead access. */
export function leadScopeFor(user: Viewer): Prisma.LeadWhereInput {
  if (hasPermission(user.role, 'leads.view.all')) return {};
  if (hasPermission(user.role, 'leads.view.own')) return { assignedToId: user.id };
  throw forbidden();
}
