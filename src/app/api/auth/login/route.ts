import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { clientIp, HttpError, parseBody, route } from '@/lib/api';
import { audit } from '@/lib/audit';
import { db } from '@/lib/db';
import { rateLimit } from '@/lib/rate-limit';
import { SESSION_COOKIE, sessionCookieOptions, signSession } from '@/lib/session';

const Body = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
});

// Compared against when the email is unknown, so response time does not reveal which emails exist.
let dummyHash: string | undefined;
const getDummyHash = () => (dummyHash ??= bcrypt.hashSync('no-such-user-placeholder', 12));

export const POST = route(async (request) => {
  const ip = clientIp(request) || 'unknown';
  const { email, password } = await parseBody(request, Body);
  if (!rateLimit(`login:${ip}`, 20, 15 * 60_000) || !rateLimit(`login:${email}`, 8, 15 * 60_000)) {
    throw new HttpError(429, 'Too many sign-in attempts. Try again in a few minutes.');
  }

  const user = await db.user.findUnique({ where: { email } });
  const valid = await bcrypt.compare(password, user?.passwordHash || getDummyHash());
  if (!user || !valid || !user.active) throw new HttpError(401, 'Email or password is incorrect.');

  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await audit(db, { actorId: user.id, action: 'LOGIN', entity: 'User', entityId: user.id, summary: 'Signed in', ip });

  const token = await signSession({ sub: user.id, role: user.role, tv: user.tokenVersion });
  const response = NextResponse.json({ ok: true, data: { id: user.id, name: user.name, role: user.role } });
  response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
  return response;
});
