import Link from 'next/link';
import { AuthCard } from '@/components/AuthCard';
import { ResetForm } from '@/components/PasswordForms';
import { db } from '@/lib/db';
import { findValidReset } from '@/lib/password-reset';
import { MIN_PASSWORD_LENGTH } from '@/lib/sign-in';

export const metadata = { title: 'Choose a new password' };

export default async function ResetPasswordPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const reset = await findValidReset(db, token);
  if (!reset) {
    return (
      <AuthCard title="This link has expired" subtitle="Reset links work once, for one hour.">
        <Link href="/forgot-password" className="btn-primary mt-6 w-full">
          Get a new link
        </Link>
      </AuthCard>
    );
  }
  return (
    <AuthCard title="Choose a new password" subtitle={`For ${reset.user.email}`}>
      <ResetForm token={token} minLength={MIN_PASSWORD_LENGTH} />
    </AuthCard>
  );
}
