'use client';

import { LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';

export function UserMenu({ name, roleLabel }: { name: string; roleLabel: string }) {
  const router = useRouter();

  async function signOut() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.replace('/login');
    router.refresh();
  }

  return (
    <div className="flex items-center gap-3">
      <div className="text-right leading-tight">
        <div className="text-sm font-medium">{name}</div>
        <div className="text-xs text-slate-500">{roleLabel}</div>
      </div>
      <button onClick={signOut} className="btn-secondary px-2.5 py-1.5" title="Sign out" aria-label="Sign out">
        <LogOut className="h-4 w-4" />
      </button>
    </div>
  );
}
