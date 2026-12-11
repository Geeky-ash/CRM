import { Role } from '@prisma/client';
import { z } from 'zod';
import { sendMail } from '@/lib/mail';
import { clientIp, HttpError, ok, parseBody, route } from '@/lib/api';
import { audit } from '@/lib/audit';
import { requirePermission } from '@/lib/auth';
import { assertSeatAvailable, INVITE_TTL_DAYS, inviteUrl, newInviteToken } from '@/lib/invitations';

const Body = z.object({
  email: z.string().trim().toLowerCase().email(),
  role: z.enum(Role),
});

/** Open invitations for the current company. */
export const GET = route(async () => {
  const { db } = await requirePermission('users.manage');
  const invitations = await db.invitation.findMany({
    where: { acceptedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
    select: { id: true, email: true, role: true, expiresAt: true, createdAt: true },
  });
  return ok(invitations);
});

/**
 * Invites someone to the company. Emails the link when SMTP is set up, and always returns it so
 * it can also be shared by hand. Re-inviting the same address replaces the earlier link.
 */
export const POST = route(async (request) => {
  const auth = await requirePermission('users.manage');
  const { db, org } = auth;
  const input = await parseBody(request, Body);

  const alreadyMember = await db.membership.findFirst({ where: { user: { email: input.email } } });
  if (alreadyMember) throw new HttpError(409, 'This person is already in your team.');
  if (input.role !== 'CLIENT') await assertSeatAvailable(db, org);

  const { token, tokenHash } = newInviteToken();
  const invitation = await db.$transaction(async (tx) => {
    await tx.invitation.deleteMany({ where: { email: input.email, acceptedAt: null } });
    const created = await tx.invitation.create({
      data: {
        organizationId: org.id,
        email: input.email,
        role: input.role,
        tokenHash,
        invitedById: auth.user.id,
        expiresAt: new Date(Date.now() + INVITE_TTL_DAYS * 86_400_000),
      },
    });
    await audit(tx, { organizationId: org.id, actorId: auth.user.id, action: 'CREATE', entity: 'Invitation', entityId: created.id, summary: `Invited ${input.email} as ${input.role}`, ip: clientIp(request) });
    return created;
  });

  const url = inviteUrl(token);
  const emailed = await sendMail(input.email, `${auth.user.name} invited you to ${org.name}`, {
    lines: [`Hi,`, `${auth.user.name} invited you to join ${org.name} on the CRM.`, `The link works for ${INVITE_TTL_DAYS} days.`],
    action: { label: 'Accept invitation', url },
  });
  return ok({ id: invitation.id, email: invitation.email, role: invitation.role, expiresAt: invitation.expiresAt, url, emailed }, 201);
});
