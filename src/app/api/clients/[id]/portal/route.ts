import { HttpError, notFound, ok, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { INVITE_TTL_DAYS, inviteUrl, newInviteToken } from '@/lib/invitations';
import { sendMail } from '@/lib/mail';
import { logAudit } from '@/lib/page';

type Ctx = { params: Promise<{ id: string }> };

/** POST /api/clients/:id/portal — an invite link for the client's own login (uses no team seat). */
export const POST = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/clients', 'clients.manage');
  const { db, org } = auth;
  const { id } = await params;
  const client = await db.client.findFirst({ where: { id } });
  if (!client) throw notFound(org.terms.client.one);
  if (!client.email) throw new HttpError(400, 'Add an email address first; the portal login uses it.');
  if (client.portalUserId) throw new HttpError(409, 'This client already has a portal login.');
  const member = await db.membership.findFirst({ where: { user: { email: client.email } } });
  if (member) throw new HttpError(409, 'Someone in your company already uses this email.');

  const { token, tokenHash } = newInviteToken();
  await db.$transaction(async (tx) => {
    await tx.invitation.deleteMany({ where: { email: client.email!, acceptedAt: null } });
    await tx.invitation.create({
      data: { organizationId: org.id, email: client.email!, role: 'CLIENT', tokenHash, invitedById: auth.user.id, expiresAt: new Date(Date.now() + INVITE_TTL_DAYS * 86_400_000) },
    });
    await logAudit(tx, auth, request, { action: 'INVITE', entity: 'Client', entityId: id, summary: `Portal invite for ${client.companyName}` });
  });
  const url = inviteUrl(token);
  const emailed = await sendMail(client.email, `Your ${org.name} client portal`, {
    lines: [`Hi ${client.contactName ?? client.companyName},`, `${org.name} has set up a portal for you to follow your work, approve deliverables and see invoices.`, `The link works for ${INVITE_TTL_DAYS} days.`],
    action: { label: 'Open your portal', url },
  });
  return ok({ url, emailed }, 201);
});
