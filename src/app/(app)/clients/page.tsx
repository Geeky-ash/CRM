import Link from 'next/link';
import { QuickForm } from '@/components/forms';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, Table, td, tdNum } from '@/components/ui';
import { requireModule } from '@/lib/auth';
import { moduleMetadata } from '@/lib/module-page';
import { can, formatters, staffOptions } from '@/lib/page';
import { clientFields } from './fields';

export const generateMetadata = () => moduleMetadata('/clients');

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const auth = await requireModule('/clients');
  const { db, org } = auth;
  const t = org.terms;
  const f = formatters(org);
  const q = (await searchParams).q?.trim();
  const [clients, staff] = await Promise.all([
    db.client.findMany({
      where: q
        ? { OR: [{ companyName: { contains: q, mode: 'insensitive' } }, { contactName: { contains: q, mode: 'insensitive' } }, { phone: { contains: q } }, { email: { contains: q, mode: 'insensitive' } }] }
        : {},
      orderBy: { companyName: 'asc' },
      take: 200,
      include: { _count: { select: { projects: true } }, invoices: { where: { status: { notIn: ['DRAFT', 'CANCELLED'] } }, select: { total: true, amountPaid: true } } },
    }),
    can(auth, 'clients.manage') ? staffOptions(db) : [],
  ]);

  return (
    <>
      <PageHeader title={t.client.many} description={`Everyone you sell to, with their ${t.project.many.toLowerCase()} and billing.`} />
      {(can(auth, 'clients.manage') || can(auth, 'finance.manage')) && (
        <QuickForm toggleLabel={`New ${t.client.one.toLowerCase()}`} action="/api/clients" submitLabel={`Add ${t.client.one.toLowerCase()}`} redirectTo="/clients/:id" fields={clientFields(staff)} />
      )}
      <form className="mb-4 flex max-w-md gap-2" role="search">
        <input name="q" defaultValue={q} placeholder="Search name, phone or email" className="input" aria-label={`Search ${t.client.many}`} />
        <button className="btn-secondary">Search</button>
      </form>
      {clients.length === 0 ? (
        <EmptyState title={q ? 'No match.' : `No ${t.client.many.toLowerCase()} yet.`}>
          {q ? 'Try another search.' : `Convert a won ${t.lead.one.toLowerCase()}, or add one with the button above.`}
        </EmptyState>
      ) : (
        <Table head={['Name', 'Contact', t.project.many, { label: 'Billed', right: true }, { label: 'Outstanding', right: true }]}>
          {clients.map((c) => {
            const billed = c.invoices.reduce((a, i) => a + Number(i.total), 0);
            const due = c.invoices.reduce((a, i) => a + Number(i.total) - Number(i.amountPaid), 0);
            return (
              <tr key={c.id} className="hover:bg-slate-50">
                <td className={td}>
                  <Link href={`/clients/${c.id}`} className="font-medium hover:text-brand-700">
                    {c.companyName}
                  </Link>
                  {c.taxId && <div className="text-xs text-slate-500">GSTIN {c.taxId}</div>}
                </td>
                <td className={`${td} text-slate-600`}>
                  <div>{c.contactName}</div>
                  <div className="text-xs">{c.phone ?? c.email}</div>
                </td>
                <td className={`${td} tabular-nums`}>{c._count.projects}</td>
                <td className={tdNum}>{f.money(billed)}</td>
                <td className={`${tdNum} ${due > 0 ? 'font-medium text-amber-700' : 'text-slate-500'}`}>{f.money(due)}</td>
              </tr>
            );
          })}
        </Table>
      )}
    </>
  );
}
