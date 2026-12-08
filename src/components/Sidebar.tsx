'use client';

import clsx from 'clsx';
import {
  BarChart3,
  Bot,
  Briefcase,
  Building2,
  FolderKanban,
  LayoutDashboard,
  type LucideIcon,
  Megaphone,
  MessagesSquare,
  ReceiptIndianRupee,
  Settings,
  Target,
  Users,
  UserSquare2,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ModuleKey } from '@/lib/module-keys';

const ICONS: Record<ModuleKey, LucideIcon> = {
  dashboard: LayoutDashboard,
  leads: FolderKanban,
  marketing: Megaphone,
  sales: Target,
  clients: Building2,
  projects: Briefcase,
  chat: MessagesSquare,
  hr: Users,
  finance: ReceiptIndianRupee,
  reports: BarChart3,
  assistant: Bot,
  settings: Settings,
  portal: UserSquare2,
};

export interface NavItem {
  href: string;
  label: string;
  key: ModuleKey;
  ready: boolean;
}

export function Sidebar({ items, header }: { items: NavItem[]; header: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <aside className="hidden w-60 shrink-0 border-r border-slate-200 bg-white lg:flex lg:flex-col">
      <div className="flex h-14 items-center border-b border-slate-200 px-3">{header}</div>
      <nav className="flex-1 space-y-0.5 p-3">
        {items.map((item) => {
          const Icon = ICONS[item.key];
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={clsx(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium',
                active ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              )}
            >
              <Icon className="h-4 w-4 shrink-0" strokeWidth={2} />
              <span className="flex-1 truncate">{item.label}</span>
              {!item.ready && <span className="text-[11px] font-normal text-slate-400">Soon</span>}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}

/** Horizontal nav for small screens. */
export function MobileNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2 lg:hidden">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className={clsx(
            'whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium',
            pathname.startsWith(item.href) ? 'bg-brand-50 text-brand-700' : 'text-slate-600'
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
