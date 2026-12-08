'use client';

import { ChevronsUpDown } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { apiFetch } from '@/lib/client-api';

interface Company {
  id: string;
  name: string;
}

/** Company name with its logo or initial; a picker when the person belongs to several companies. */
export function OrgSwitcher({ current, companies, logoUrl, brandColor }: { current: Company; companies: Company[]; logoUrl: string | null; brandColor: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const badge = logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={logoUrl} alt="" className="h-7 w-7 rounded object-contain" />
  ) : (
    <span className="flex h-7 w-7 items-center justify-center rounded text-xs font-bold text-white" style={{ backgroundColor: brandColor }}>
      {current.name.slice(0, 1).toUpperCase()}
    </span>
  );

  async function switchTo(organizationId: string) {
    if (organizationId === current.id) return;
    setBusy(true);
    try {
      await apiFetch('/api/auth/switch-org', { method: 'POST', body: { organizationId } });
      router.replace('/');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      {badge}
      {companies.length > 1 ? (
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Switch company</span>
          <select
            value={current.id}
            disabled={busy}
            onChange={(e) => switchTo(e.target.value)}
            className="w-full appearance-none truncate bg-transparent pr-5 text-sm font-semibold focus:outline-none"
          >
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <ChevronsUpDown className="pointer-events-none absolute right-0 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
        </label>
      ) : (
        <span className="truncate text-sm font-semibold">{current.name}</span>
      )}
    </div>
  );
}
