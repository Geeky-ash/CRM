import { createHash, randomBytes } from 'node:crypto';
import type { Db } from '@/lib/db';
import { HttpError } from '@/lib/api';
import { PLANS } from '@/lib/plans';
import type { Plan } from '@prisma/client';

export const INVITE_TTL_DAYS = 7;

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** A random token for the invite link; only its hash is stored. */
export function newInviteToken() {
  const token = randomBytes(32).toString('base64url');
  return { token, tokenHash: hashToken(token) };
}

export function inviteUrl(token: string) {
  const base = (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
  return `${base}/invite/${token}`;
}

/** Throws if adding one more person would exceed the plan's seats (active members + open invites). */
export async function assertSeatAvailable(db: Db, org: { id: string; plan: Plan }) {
  const [members, pending] = await Promise.all([
    db.membership.count({ where: { organizationId: org.id, status: 'ACTIVE', role: { not: 'CLIENT' } } }),
    db.invitation.count({ where: { organizationId: org.id, acceptedAt: null, expiresAt: { gt: new Date() }, role: { not: 'CLIENT' } } }),
  ]);
  const max = PLANS[org.plan].maxUsers;
  if (members + pending >= max) {
    throw new HttpError(402, `Your ${PLANS[org.plan].label} plan allows ${max} team members. Upgrade to add more.`);
  }
}

/** The invitation for a link token, if it is still usable. */
export async function findUsableInvitation(db: Db, token: string) {
  const invitation = await db.invitation.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { organization: { select: { id: true, name: true, status: true } } },
  });
  if (!invitation || invitation.acceptedAt || invitation.expiresAt < new Date() || invitation.organization.status !== 'ACTIVE') return null;
  return invitation;
}
