import { AuthCard } from '@/components/AuthCard';
import { db } from '@/lib/db';
import { findUsableInvitation } from '@/lib/invitations';
import { ROLE_LABELS } from '@/lib/permissions';
import { AcceptInviteForm } from './AcceptInviteForm';

export const metadata = { title: 'Join your team' };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invitation = await findUsableInvitation(db, token);
  if (!invitation) {
    return <AuthCard title="Invitation not valid" subtitle="It may have expired or already been used. Ask your administrator for a new link." >{null}</AuthCard>;
  }
  const hasAccount = Boolean(await db.user.findUnique({ where: { email: invitation.email }, select: { id: true } }));

  return (
    <AuthCard
      title={`Join ${invitation.organization.name}`}
      subtitle={
        <>
          You were invited as <strong>{ROLE_LABELS[invitation.role]}</strong> using {invitation.email}.
        </>
      }
    >
      <AcceptInviteForm token={token} hasAccount={hasAccount} />
    </AuthCard>
  );
}
