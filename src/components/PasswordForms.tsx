'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { apiFetch } from '@/lib/client-api';

export function ForgotForm() {
  const [state, setState] = useState<'idle' | 'pending' | 'sent' | 'no-mail'>('idle');
  const [error, setError] = useState('');
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState('pending');
    setError('');
    try {
      const r = await apiFetch<{ emailed: boolean }>('/api/auth/forgot', { method: 'POST', body: { email: new FormData(e.currentTarget).get('email') } });
      setState(r.emailed ? 'sent' : 'no-mail');
    } catch (err) {
      setError((err as Error).message);
      setState('idle');
    }
  }
  if (state === 'sent') return <p className="mt-6 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-800" role="status">If that email has an account, a reset link is on its way. It works for one hour.</p>;
  if (state === 'no-mail') return <p className="mt-6 rounded-lg bg-amber-50 p-4 text-sm text-amber-900" role="status">Email is not set up for this workspace yet. Ask your administrator for a reset link (Settings → Team).</p>;
  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-4">
      <label className="block">
        <span className="text-sm font-medium text-slate-700">Email</span>
        <input name="email" type="email" required autoComplete="username" className="input mt-1" />
      </label>
      {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}
      <button type="submit" disabled={state === 'pending'} className="btn-primary w-full">
        {state === 'pending' ? 'Sending…' : 'Send reset link'}
      </button>
    </form>
  );
}

export function ResetForm({ token, minLength }: { token: string; minLength: number }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (f.get('password') !== f.get('confirm')) return setError('The two passwords do not match.');
    setPending(true);
    setError('');
    try {
      await apiFetch('/api/auth/reset', { method: 'POST', body: { token, password: f.get('password') } });
      setDone(true);
      setTimeout(() => router.replace('/login'), 1500);
    } catch (err) {
      setError((err as Error).message);
      setPending(false);
    }
  }
  if (done) return <p className="mt-6 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-800" role="status">Password changed. Taking you to sign in…</p>;
  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-4">
      <label className="block">
        <span className="text-sm font-medium text-slate-700">New password</span>
        <input name="password" type="password" required minLength={minLength} autoComplete="new-password" className="input mt-1" />
        <span className="mt-1 block text-xs text-slate-500">At least {minLength} characters.</span>
      </label>
      <label className="block">
        <span className="text-sm font-medium text-slate-700">Repeat it</span>
        <input name="confirm" type="password" required minLength={minLength} autoComplete="new-password" className="input mt-1" />
      </label>
      {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}
      <button type="submit" disabled={pending} className="btn-primary w-full">
        {pending ? 'Saving…' : 'Set new password'}
      </button>
      <p className="text-center text-sm">
        <Link href="/login" className="text-slate-500 hover:underline">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
