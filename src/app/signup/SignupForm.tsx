'use client';

import clsx from 'clsx';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ApiError, apiFetch } from '@/lib/client-api';

interface IndustryOption {
  value: string;
  label: string;
  tagline: string;
}

export function SignupForm({ industries }: { industries: IndustryOption[] }) {
  const router = useRouter();
  const [industry, setIndustry] = useState(industries[0]?.value ?? 'GENERAL');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = { ...Object.fromEntries(new FormData(event.currentTarget)), industry };
    setPending(true);
    setError('');
    setFieldErrors({});
    try {
      await apiFetch('/api/auth/signup', { method: 'POST', body });
      router.replace('/settings?welcome=1');
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiError && e.details) setFieldErrors(e.details);
      setPending(false);
    }
  }

  const err = (name: string) => fieldErrors[name]?.[0] && <span className="mt-1 block text-xs text-rose-600">{fieldErrors[name][0]}</span>;

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-4">
      <fieldset>
        <legend className="text-sm font-medium text-slate-700">What kind of business is it?</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {industries.map((i) => (
            <button
              type="button"
              key={i.value}
              onClick={() => setIndustry(i.value)}
              aria-pressed={industry === i.value}
              className={clsx(
                'rounded-lg border p-3 text-left',
                industry === i.value ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-100' : 'border-slate-200 hover:bg-slate-50'
              )}
            >
              <div className="text-sm font-medium">{i.label}</div>
              <div className="mt-0.5 text-xs text-slate-500">{i.tagline}</div>
            </button>
          ))}
        </div>
      </fieldset>
      <label className="block">
        <span className="text-sm font-medium text-slate-700">Company name</span>
        <input name="companyName" required className="input mt-1" />
        {err('companyName')}
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="text-sm font-medium text-slate-700">Your name</span>
          <input name="name" required autoComplete="name" className="input mt-1" />
          {err('name')}
        </label>
        <label className="block">
          <span className="text-sm font-medium text-slate-700">Phone</span>
          <input name="phone" autoComplete="tel" className="input mt-1" />
        </label>
      </div>
      <label className="block">
        <span className="text-sm font-medium text-slate-700">Work email</span>
        <input name="email" type="email" required autoComplete="email" className="input mt-1" />
        {err('email')}
      </label>
      <label className="block">
        <span className="text-sm font-medium text-slate-700">Password</span>
        <input name="password" type="password" required minLength={10} autoComplete="new-password" className="input mt-1" />
        {err('password')}
      </label>
      {error && !Object.keys(fieldErrors).length && <p className="text-sm text-rose-600">{error}</p>}
      <button type="submit" disabled={pending} className="btn-primary w-full">
        {pending ? 'Setting up your workspace…' : 'Create account'}
      </button>
    </form>
  );
}
