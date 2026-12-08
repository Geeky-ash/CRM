import Link from 'next/link';
import { OrgSwitcher } from '@/components/OrgSwitcher';
import { MobileNav, Sidebar } from '@/components/Sidebar';
import { UserMenu } from '@/components/UserMenu';
import { requirePageAuth } from '@/lib/auth';
import { db as rootDb } from '@/lib/db';
import { modulesFor } from '@/lib/modules';
import { hasPermission, ROLE_LABELS } from '@/lib/permissions';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const auth = await requirePageAuth();
  const { org } = auth;
  const items = modulesFor(auth.role, org).map((m) => ({ href: m.href, label: m.label(org.terms), key: m.key, ready: m.ready }));

  // Companies this person can switch to (membership lookups cross companies, so the root client is used).
  const companies = (
    await rootDb.membership.findMany({
      where: { userId: auth.user.id, status: 'ACTIVE', organization: { status: 'ACTIVE' } },
      select: { organization: { select: { id: true, name: true } } },
      orderBy: { organization: { name: 'asc' } },
    })
  ).map((m) => m.organization);

  const trialDaysLeft =
    org.plan === 'TRIAL' && org.trialEndsAt ? Math.ceil((org.trialEndsAt.getTime() - Date.now()) / 86_400_000) : null;

  const switcher = (
    <OrgSwitcher current={{ id: org.id, name: org.name }} companies={companies} logoUrl={org.logoUrl} brandColor={org.brandColor} />
  );

  return (
    <div className="flex min-h-screen">
      <Sidebar items={items} header={switcher} />
      <div className="flex min-w-0 flex-1 flex-col">
        {trialDaysLeft !== null && trialDaysLeft <= 7 && (
          <div className="bg-amber-50 px-4 py-2 text-center text-xs text-amber-800">
            {trialDaysLeft > 0 ? `Free trial: ${trialDaysLeft} day${trialDaysLeft === 1 ? '' : 's'} left.` : 'Your free trial has ended.'}{' '}
            {hasPermission(auth.role, 'settings.manage') && (
              <Link href="/settings?tab=plan" className="font-medium underline">
                See plans
              </Link>
            )}
          </div>
        )}
        <header className="flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="min-w-0 lg:hidden">{switcher}</div>
          <span className="hidden lg:block" />
          <UserMenu name={auth.user.name} roleLabel={auth.designation || ROLE_LABELS[auth.role]} />
        </header>
        <MobileNav items={items} />
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
