import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { clientIp, HttpError, parseBody, route } from '@/lib/api';
import { audit } from '@/lib/audit';
import { db } from '@/lib/db';
import { findUsableInvitation } from '@/lib/invitations';
import { rateLimit } from '@/lib/rate-limit';
import { hashPassword, MIN_PASSWORD_LENGTH, signedInResponse } from '@/lib/sign-in';

const Body = z.object({
  token: z.string().min(20).max(200),
  name: z.string().trim().min(1).max(120).optional(),
  password: z.string().min(1).max(200),
});

/**
 * Accepts an invitation. New people choose their name and password; people who already have an
 * account (e.g. in another company) confirm with their existing password.
 */
export const POST = route(async (request) => {
  const ip = clientIp(request) || 'unknown';
  if (!(await rateLimit(`invite:${ip}`, 20, 15 * 60_000))) throw new HttpError(429, 'Too many attempts. Try again later.');
  const input = await parseBody(request, Body);

  const invitation = await findUsableInvitation(db, input.token);
  if (!invitation) throw new HttpError(410, 'This invitation has expired or was already used. Ask for a new one.');

  const existing = await db.user.findUnique({ where: { email: invitation.email } });
  if (existing) {
    if (!existing.active || !(await bcrypt.compare(input.password, existing.passwordHash))) {
      throw new HttpError(401, 'Password is incorrect.');
    }
  } else {
    if (!input.name) throw new HttpError(400, 'Enter your name.', { name: ['Required'] });
    if (input.password.length < MIN_PASSWORD_LENGTH) {
      throw new HttpError(400, `Use at least ${MIN_PASSWORD_LENGTH} characters.`, { password: [`At least ${MIN_PASSWORD_LENGTH} characters`] });
    }
  }

  const user = await db.$transaction(async (tx) => {
    const user =
      existing ?? (await tx.user.create({ data: { email: invitation.email, name: input.name!, passwordHash: await hashPassword(input.password) } }));
    await tx.membership.upsert({
      where: { organizationId_userId: { organizationId: invitation.organizationId, userId: user.id } },
      create: { organizationId: invitation.organizationId, userId: user.id, role: invitation.role, lastUsedAt: new Date() },
      update: { role: invitation.role, status: 'ACTIVE', lastUsedAt: new Date() },
    });
    // Conditional update: two parallel accepts cannot both succeed.
    const { count } = await tx.invitation.updateMany({ where: { id: invitation.id, acceptedAt: null }, data: { acceptedAt: new Date() } });
    if (!count) throw new HttpError(410, 'This invitation was already used.');
    if (invitation.role === 'CLIENT') {
      // A portal login: link it to the client record with this email, and to its projects' client rooms.
      const client = await tx.client.findFirst({ where: { organizationId: invitation.organizationId, email: invitation.email, portalUserId: null } });
      if (client) {
        await tx.client.update({ where: { id: client.id }, data: { portalUserId: user.id } });
        const rooms = await tx.chatChannel.findMany({ where: { organizationId: invitation.organizationId, kind: 'PROJECT_CLIENT', project: { clientId: client.id } }, select: { id: true } });
        for (const r of rooms) {
          await tx.channelMember.upsert({
            where: { channelId_userId: { channelId: r.id, userId: user.id } },
            create: { organizationId: invitation.organizationId, channelId: r.id, userId: user.id },
            update: {},
          });
        }
      }
    }
    await audit(tx, { organizationId: invitation.organizationId, actorId: user.id, action: 'JOIN', entity: 'Membership', summary: `${user.name} joined as ${invitation.role}`, ip });
    return user;
  });

  return signedInResponse(user, invitation.organizationId, { organizationId: invitation.organizationId });
});
