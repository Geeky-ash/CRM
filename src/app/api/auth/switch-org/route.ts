import { z } from 'zod';
import { forbidden, parseBody, route } from '@/lib/api';
import { requireAuth } from '@/lib/auth';
import { db } from '@/lib/db';
import { signedInResponse } from '@/lib/sign-in';

const Body = z.object({ organizationId: z.string().uuid() });

/** Moves the session to another company the person belongs to. */
export const POST = route(async (request) => {
  const auth = await requireAuth();
  const { organizationId } = await parseBody(request, Body);
  const membership = await db.membership.findFirst({
    where: { userId: auth.user.id, organizationId, status: 'ACTIVE', organization: { status: 'ACTIVE' } },
    include: { user: { select: { id: true, tokenVersion: true } } },
  });
  if (!membership) throw forbidden();
  await db.membership.update({ where: { id: membership.id }, data: { lastUsedAt: new Date() } });
  return signedInResponse(membership.user, organizationId, { organizationId });
});
