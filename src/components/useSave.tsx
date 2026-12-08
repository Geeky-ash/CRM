'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ApiError, apiFetch } from '@/lib/client-api';

/** Runs an API call with pending/error/success state, then refreshes server components. */
export function useSave() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [saved, setSaved] = useState(false);

  async function run<T>(url: string, method: string, body?: unknown): Promise<T | undefined> {
    setPending(true);
    setError('');
    setFieldErrors({});
    setSaved(false);
    try {
      const result = await apiFetch<T>(url, { method, body });
      setSaved(true);
      router.refresh();
      return result;
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiError && e.details) setFieldErrors(e.details);
      return undefined;
    } finally {
      setPending(false);
    }
  }

  return { run, pending, error, fieldErrors, saved };
}

export function Feedback({ error, saved, savedText = 'Saved.' }: { error: string; saved: boolean; savedText?: string }) {
  if (error) return <p className="text-sm text-rose-600">{error}</p>;
  if (saved) return <p className="text-sm text-emerald-600">{savedText}</p>;
  return null;
}
