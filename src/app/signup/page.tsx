import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthCard } from '@/components/AuthCard';
import { getAuth } from '@/lib/auth';
import { TRIAL_DAYS } from '@/lib/plans';
import { INDUSTRY_TEMPLATES } from '@/lib/templates';
import { SignupForm } from './SignupForm';

export const metadata = { title: 'Create your account' };

export default async function SignupPage() {
  if (await getAuth()) redirect('/');
  const industries = Object.entries(INDUSTRY_TEMPLATES).map(([value, t]) => ({ value, label: t.label, tagline: t.tagline }));
  return (
    <AuthCard wide title="Start your free trial" subtitle={`${TRIAL_DAYS} days, every feature, no card needed.`}>
      <SignupForm industries={industries} />
      <p className="mt-6 text-center text-sm text-slate-500">
        Already have an account?{' '}
        <Link href="/login" className="font-medium text-brand-600 hover:underline">
          Sign in
        </Link>
      </p>
    </AuthCard>
  );
}
