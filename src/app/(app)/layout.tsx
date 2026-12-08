import { MobileNav, Sidebar } from '@/components/Sidebar';
import { UserMenu } from '@/components/UserMenu';
import { requirePageUser } from '@/lib/auth';
import { modulesFor } from '@/lib/modules';
import { ROLE_LABELS } from '@/lib/permissions';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageUser();
  const items = modulesFor(user.role).map(({ href, label, icon }) => ({ href, label, icon }));
  const companyName = process.env.COMPANY_NAME || 'SMARTINDIA';

  return (
    <div className="flex min-h-screen">
      <Sidebar items={items} companyName={companyName} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
          <span className="text-sm font-semibold lg:hidden">{companyName} CRM</span>
          <span className="hidden lg:block" />
          <UserMenu name={user.name} roleLabel={ROLE_LABELS[user.role]} />
        </header>
        <MobileNav items={items} />
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
