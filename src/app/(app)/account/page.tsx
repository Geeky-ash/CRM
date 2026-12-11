import { QuickForm } from '@/components/forms';
import { PageHeader } from '@/components/PageHeader';
import { Section } from '@/components/ui';
import { requirePageAuth } from '@/lib/auth';
import { db } from '@/lib/db';
import { ROLE_LABELS } from '@/lib/permissions';
import { MIN_PASSWORD_LENGTH } from '@/lib/sign-in';

export const metadata = { title: 'My account' };

export default async function AccountPage() {
  const auth = await requirePageAuth();
  const me = await db.user.findUniqueOrThrow({ where: { id: auth.user.id }, select: { name: true, email: true, phone: true } });
  return (
    <>
      <PageHeader title="My account" description={`${me.email} · ${auth.designation || ROLE_LABELS[auth.role]} at ${auth.org.name}`} />
      <div className="grid max-w-4xl gap-6 lg:grid-cols-2">
        <Section title="Profile">
          <QuickForm
            action="/api/auth/password"
            method="PATCH"
            columns={1}
            submitLabel="Save"
            fields={[
              { name: 'name', label: 'Name', required: true, defaultValue: me.name },
              { name: 'phone', label: 'Phone', type: 'tel', defaultValue: me.phone ?? '' },
            ]}
          />
        </Section>
        <Section title="Password">
          <QuickForm
            action="/api/auth/password"
            columns={1}
            submitLabel="Change password"
            savedText="Password changed. Other devices are signed out."
            fields={[
              { name: 'currentPassword', label: 'Current password', type: 'password', required: true },
              { name: 'newPassword', label: 'New password', type: 'password', required: true, hint: `At least ${MIN_PASSWORD_LENGTH} characters.` },
            ]}
          />
        </Section>
      </div>
    </>
  );
}
