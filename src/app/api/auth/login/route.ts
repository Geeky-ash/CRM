import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { clientIp, HttpError, parseBody, route } from '@/lib/api';
import { audit } from '@/lib/audit';
import { db } from '@/lib/db';
import { rateLimit } from '@/lib/rate-limit';
import { dummyPasswordHash, signedInResponse } from '@/lib/sign-in';

const Body = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
});

/** Signs in to the company the person used most recently. */
export const POST = route(async (request) => {
  const ip = clientIp(request) || 'unknown';
  const { email, password } = await parseBody(request, Body);
  if (!(await rateLimit(`login:${ip}`, 20, 15 * 60_000)) || !(await rateLimit(`login:${email}`, 8, 15 * 60_000))) {
    throw new HttpError(429, 'Too many sign-in attempts. Try again in a few minutes.');
  }

  const user = await db.user.findUnique({ where: { email } });
  const valid = await bcrypt.compare(password, user?.passwordHash || dummyPasswordHash());
  if (!user || !valid || !user.active) throw new HttpError(401, 'Email or password is incorrect.');

  const membership = await db.membership.findFirst({
    where: { userId: user.id, status: 'ACTIVE', organization: { status: 'ACTIVE' } },
    orderBy: [{ lastUsedAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'asc' }],
  });
  if (!membership) throw new HttpError(403, 'Your account is not active in any company. Ask your administrator.');

  await db.$transaction([
    db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } }),
    db.membership.update({ where: { id: membership.id }, data: { lastUsedAt: new Date() } }),
    audit(db, { organizationId: membership.organizationId, actorId: user.id, action: 'LOGIN', entity: 'User', entityId: user.id, summary: 'Signed in', ip }),
  ]);

  return signedInResponse(user, membership.organizationId, { id: user.id, name: user.name });
});
