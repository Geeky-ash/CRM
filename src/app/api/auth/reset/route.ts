import { z } from 'zod';
import { clientIp, HttpError, ok, parseBody, route } from '@/lib/api';
import { audit } from '@/lib/audit';
import { db } from '@/lib/db';
import { findValidReset } from '@/lib/password-reset';
import { rateLimit } from '@/lib/rate-limit';
import { hashPassword, MIN_PASSWORD_LENGTH } from '@/lib/sign-in';

/** POST { token, password } — sets the new password and signs the person out everywhere. */
export const POST = route(async (request) => {
  const ip = clientIp(request) || 'unknown';
  if (!(await rateLimit(`reset:${ip}`, 20, 15 * 60_000))) throw new HttpError(429, 'Too many attempts. Try again later.');
  const input = await parseBody(request, z.object({ token: z.string().min(20).max(200), password: z.string().min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`).max(200) }));
  const reset = await findValidReset(db, input.token);
  if (!reset) throw new HttpError(400, 'This link has expired or was already used. Ask for a new one.');
  const passwordHash = await hashPassword(input.password);
  await db.$transaction(async (tx) => {
    const used = await tx.passwordReset.updateMany({ where: { id: reset.id, usedAt: null }, data: { usedAt: new Date() } });
    if (!used.count) throw new HttpError(400, 'This link was already used.');
    await tx.user.update({ where: { id: reset.userId }, data: { passwordHash, tokenVersion: { increment: 1 } } });
    await tx.passwordReset.deleteMany({ where: { userId: reset.userId, usedAt: null } });
    const m = await tx.membership.findFirst({ where: { userId: reset.userId }, select: { organizationId: true } });
    if (m) await audit(tx, { organizationId: m.organizationId, actorId: reset.userId, action: 'PASSWORD_RESET', entity: 'User', entityId: reset.userId, summary: 'Password reset by email link', ip });
  });
  return ok({ done: true });
});
