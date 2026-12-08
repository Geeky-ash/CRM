'use client';

import { Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ApiError, apiFetch } from '@/lib/client-api';

export function NewLeadForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formEl = event.currentTarget;
    const body = Object.fromEntries(new FormData(formEl));
    setPending(true);
    setError('');
    setFieldErrors({});
    try {
      await apiFetch('/api/leads', { method: 'POST', body });
      formEl.reset();
      setOpen(false);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiError && e.details) setFieldErrors(e.details);
    } finally {
      setPending(false);
    }
  }

  if (!open) {
    return (
      <div className="mb-4">
        <button className="btn-primary" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> New lead
        </button>
      </div>
    );
  }

  const err = (name: string) => fieldErrors[name]?.[0] && <span className="text-xs text-rose-600">{fieldErrors[name][0]}</span>;

  return (
    <form onSubmit={onSubmit} className="card mb-6 grid gap-4 p-5 sm:grid-cols-2">
      <label className="block">
        <span className="text-sm font-medium">Name *</span>
        <input name="name" required className="input mt-1" />
        {err('name')}
      </label>
      <label className="block">
        <span className="text-sm font-medium">Company</span>
        <input name="company" className="input mt-1" />
      </label>
      <label className="block">
        <span className="text-sm font-medium">Email</span>
        <input name="email" type="email" className="input mt-1" />
        {err('email')}
      </label>
      <label className="block">
        <span className="text-sm font-medium">Phone</span>
        <input name="phone" className="input mt-1" />
      </label>
      <label className="block">
        <span className="text-sm font-medium">Deal value (₹)</span>
        <input name="dealValue" inputMode="decimal" placeholder="0" className="input mt-1" />
        {err('dealValue')}
      </label>
      <label className="block">
        <span className="text-sm font-medium">Source</span>
        <select name="source" className="input mt-1" defaultValue="MANUAL">
          <option value="MANUAL">Manual</option>
          <option value="REFERRAL">Referral</option>
          <option value="WEBSITE_FORM">Website form</option>
          <option value="META_ADS">Meta ads</option>
          <option value="WHATSAPP">WhatsApp</option>
          <option value="OTHER">Other</option>
        </select>
      </label>
      <label className="block sm:col-span-2">
        <span className="text-sm font-medium">Requirements</span>
        <textarea name="requirements" rows={3} className="input mt-1" />
      </label>
      {error && <p className="text-sm text-rose-600 sm:col-span-2">{error}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <button type="submit" className="btn-primary" disabled={pending}>
          {pending ? 'Saving…' : 'Create lead'}
        </button>
        <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
