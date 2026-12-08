import { ok, route } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { ROLE_PERMISSIONS } from '@/lib/permissions';

export const GET = route(async () => {
  const user = await requireUser();
  return ok({ ...user, permissions: ROLE_PERMISSIONS[user.role] });
});
