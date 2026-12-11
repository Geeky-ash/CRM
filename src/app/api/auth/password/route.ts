import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { clientIp, HttpError, parseBody, route } from '@/lib/api';
import { audit } from '@/lib/audit';
import { requireAuth } from '@/lib/auth';
import { db } from '@/lib/db';
import { hashPassword, MIN_PASSWORD_LENGTH, signedInResponse } from '@/lib/sign-in';

/** POST { currentPassword, newPassword } — other devices are signed out; this one stays signed in. */
export const POST = route(async (request) => {
  const auth = await requireAuth();
  const input = await parseBody(
    request,
    z.object({ currentPassword: z.string().min(1, 'Enter your current password').max(200), newPassword: z.string().min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`).max(200) })
  );
  const user = await db.user.findUniqueOrThrow({ where: { id: auth.user.id } });
  if (!(await bcrypt.compare(input.currentPassword, user.passwordHash))) throw new HttpError(400, 'Current password is wrong.', { currentPassword: ['Wrong password'] });
  const updated = await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(input.newPassword), tokenVersion: { increment: 1 } } });
  await audit(db, { organizationId: auth.org.id, actorId: user.id, action: 'PASSWORD_CHANGE', entity: 'User', entityId: user.id, summary: 'Changed password', ip: clientIp(request) });
  return signedInResponse(updated, auth.org.id, { changed: true });
});

/** PATCH { name, phone } — your own profile. */
export const PATCH = route(async (request) => {
  const auth = await requireAuth();
  const input = await parseBody(request, z.object({ name: z.string().trim().min(1, 'Required').max(120), phone: z.string().trim().max(30).optional().transform((v) => v || null) }));
  await db.user.update({ where: { id: auth.user.id }, data: input });
  return Response.json({ ok: true, data: { saved: true } });
});
