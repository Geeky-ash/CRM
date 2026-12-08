import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthCard } from '@/components/AuthCard';
import { getAuth } from '@/lib/auth';
import { LoginForm } from './LoginForm';

export const metadata = { title: 'Sign in' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await getAuth()) redirect('/');
  const { next } = await searchParams;
  // Only same-site paths, never an absolute URL (open redirect).
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : '/';

  return (
    <AuthCard title="Sign in" subtitle="Welcome back.">
      <LoginForm next={safeNext} />
      <p className="mt-6 text-center text-sm text-slate-500">
        New here?{' '}
        <Link href="/signup" className="font-medium text-brand-600 hover:underline">
          Create a company account
        </Link>
      </p>
    </AuthCard>
  );
}
