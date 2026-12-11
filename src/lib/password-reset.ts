import type { Db } from '@/lib/db';
import { hashToken, newInviteToken } from '@/lib/invitations';

export const RESET_TTL_MINUTES = 60;

export function resetUrl(token: string) {
  return `${(process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '')}/reset-password/${token}`;
}

/** A fresh one-hour reset link; any earlier unused links for this person stop working. */
export async function createResetLink(db: Db, userId: string) {
  const { token, tokenHash } = newInviteToken();
  await db.passwordReset.deleteMany({ where: { userId, usedAt: null } });
  await db.passwordReset.create({ data: { userId, tokenHash, expiresAt: new Date(Date.now() + RESET_TTL_MINUTES * 60_000) } });
  return resetUrl(token);
}

export async function findValidReset(db: Db, token: string) {
  const r = await db.passwordReset.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: { select: { id: true, email: true, name: true, active: true } } } });
  if (!r || r.usedAt || r.expiresAt < new Date() || !r.user.active) return null;
  return r;
}
