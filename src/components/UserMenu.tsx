'use client';

import { LogOut, UserRound } from 'lucide-react';
import Link from 'next/link';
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
      <Link href="/account" className="hidden rounded-lg px-2 py-1 text-right leading-tight transition-colors hover:bg-slate-100 sm:block" title="My account">
        <div className="text-sm font-medium">{name}</div>
        <div className="text-xs text-slate-500">{roleLabel}</div>
      </Link>
      <Link href="/account" className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 sm:hidden" aria-label="My account">
        <UserRound className="h-[18px] w-[18px]" aria-hidden />
      </Link>
      <button onClick={signOut} className="btn-secondary px-2.5 py-1.5" title="Sign out" aria-label="Sign out">
        <LogOut className="h-4 w-4" />
      </button>
    </div>
  );
}
