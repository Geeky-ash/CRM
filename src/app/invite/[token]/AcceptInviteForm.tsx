'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { apiFetch } from '@/lib/client-api';

export function AcceptInviteForm({ token, hasAccount }: { token: string; hasAccount: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setError('');
    try {
      await apiFetch('/api/invitations/accept', { method: 'POST', body: { token, ...form } });
      router.replace('/');
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-4">
      {hasAccount ? (
        <p className="text-sm text-slate-600">You already have an account. Enter your password to join.</p>
      ) : (
        <label className="block">
          <span className="text-sm font-medium text-slate-700">Your name</span>
          <input name="name" required autoComplete="name" className="input mt-1" />
        </label>
      )}
      <label className="block">
        <span className="text-sm font-medium text-slate-700">{hasAccount ? 'Password' : 'Choose a password'}</span>
        <input
          name="password"
          type="password"
          required
          minLength={hasAccount ? 1 : 10}
          autoComplete={hasAccount ? 'current-password' : 'new-password'}
          className="input mt-1"
        />
      </label>
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <button type="submit" disabled={pending} className="btn-primary w-full">
        {pending ? 'Joining…' : 'Join team'}
      </button>
    </form>
  );
}
