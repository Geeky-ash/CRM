import type { Prisma } from '@prisma/client';
import Link from 'next/link';
import { ActionButton, PromptButton, QuickForm } from '@/components/forms';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, Section, Stat, StatusBadge, Table, Tabs, td, tdNum } from '@/components/ui';
import { requireModule } from '@/lib/auth';
import { addDays, dateOnly, localDateString } from '@/lib/dates';
import { moduleMetadata } from '@/lib/module-page';
import { can, enumOptions, formatters } from '@/lib/page';

export const generateMetadata = () => moduleMetadata('/finance');

const TABS = ['overview', 'invoices', 'quotations', 'cashbook', 'purchases', 'parties', 'catalogue'] as const;
type Tab = (typeof TABS)[number];
const INVOICE_FILTERS = ['DRAFT', 'SENT', 'PARTIALLY_PAID', 'OVERDUE', 'PAID', 'CANCELLED'];

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ tab?: string; status?: string; month?: string }> }) {
  const auth = await requireModule('/finance');
  const { db, org } = auth;
  const f = formatters(org);
  const sp = await searchParams;
  const tab: Tab = (TABS as readonly string[]).includes(sp.tab ?? '') ? (sp.tab as Tab) : 'overview';
  const manage = can(auth, 'finance.manage');
  const todayIso = localDateString(new Date(), org.timezone);
  const label = (t: Tab) => (t === 'cashbook' ? 'Cashbook' : t.charAt(0).toUpperCase() + t.slice(1));

  return (
    <>
      <PageHeader
        title="Finance"
        description="Quotations, invoices, payments and books."
        actions={
          manage && (
            <div className="flex flex-wrap gap-2">
              <Link className="btn-secondary" href="/finance/quotations/new">
                New quotation
              </Link>
              <Link className="btn-primary" href="/finance/invoices/new">
                New invoice
              </Link>
            </div>
          )
        }
      />
      <Tabs active={tab} tabs={TABS.map((t) => ({ key: t, label: label(t), href: `/finance?tab=${t}` }))} />

      {tab === 'overview' && <Overview />}
      {tab === 'invoices' && <Invoices />}
      {tab === 'quotations' && <Quotations />}
      {tab === 'cashbook' && <Cashbook />}
      {tab === 'purchases' && <Purchases />}
      {tab === 'parties' && <Parties />}
      {tab === 'catalogue' && <Catalogue />}
    </>
  );

  async function Overview() {
    const monthStart = dateOnly(`${todayIso.slice(0, 7)}-01`);
    const [open, overdue, monthPaid, monthInvoiced, cash, recent] = await Promise.all([
      db.invoice.aggregate({ where: { status: { in: ['SENT', 'PARTIALLY_PAID', 'OVERDUE'] } }, _sum: { total: true, amountPaid: true }, _count: true }),
      db.invoice.aggregate({ where: { status: 'OVERDUE' }, _sum: { total: true, amountPaid: true }, _count: true }),
      db.payment.aggregate({ where: { paidOn: { gte: monthStart } }, _sum: { amount: true } }),
      db.invoice.aggregate({ where: { issueDate: { gte: monthStart }, status: { notIn: ['DRAFT', 'CANCELLED'] } }, _sum: { total: true, taxTotal: true } }),
      db.cashEntry.groupBy({ by: ['type'], where: { date: { gte: monthStart } }, _sum: { amount: true } }),
      db.invoice.findMany({ where: { status: { in: ['SENT', 'PARTIALLY_PAID', 'OVERDUE'] } }, orderBy: { dueDate: 'asc' }, take: 8 }),
    ]);
    const sum = (t: string) => Number(cash.find((c) => c.type === t)?._sum.amount ?? 0);
    const outstanding = Number(open._sum.total ?? 0) - Number(open._sum.amountPaid ?? 0);
    const overdueAmt = Number(overdue._sum.total ?? 0) - Number(overdue._sum.amountPaid ?? 0);
    return (
      <>
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Outstanding" value={f.money(outstanding)} hint={`${open._count} open invoice${open._count === 1 ? '' : 's'}`} />
          <Stat label="Overdue" value={f.money(overdueAmt)} hint={`${overdue._count} invoice${overdue._count === 1 ? '' : 's'}`} tone={overdueAmt > 0 ? 'red' : undefined} />
          <Stat label="Collected this month" value={f.money(monthPaid._sum.amount)} tone="green" />
          <Stat label="Invoiced this month" value={f.money(monthInvoiced._sum.total)} hint={`Tax ${f.money(monthInvoiced._sum.taxTotal)}`} />
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          <Section title="Due soonest" className="lg:col-span-2">
            {recent.length === 0 ? (
              <p className="text-sm text-slate-500">Nothing outstanding.</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {recent.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <Link className="font-medium hover:text-brand-700" href={`/finance/invoices/${i.id}`}>
                      {i.number} <span className="font-normal text-slate-500">· {i.billToName}</span>
                    </Link>
                    <span className="flex items-center gap-3">
                      <span className={i.status === 'OVERDUE' ? 'text-rose-700' : 'text-slate-600'}>due {f.day(i.dueDate)}</span>
                      <span className="tabular-nums">{f.money(Number(i.total) - Number(i.amountPaid))}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title="Cash this month">
            <dl className="space-y-2 text-sm">
              {[
                ['Money in', sum('PAYMENT_IN') + sum('INCOME'), 'text-emerald-700'],
                ['Money out', sum('PAYMENT_OUT') + sum('EXPENSE'), 'text-rose-700'],
              ].map(([l, v, c]) => (
                <div key={l as string} className="flex justify-between">
                  <dt className="text-slate-500">{l as string}</dt>
                  <dd className={`font-medium tabular-nums ${c}`}>{f.money(v as number)}</dd>
                </div>
              ))}
              <div className="flex justify-between border-t border-slate-100 pt-2 font-semibold">
                <dt>Net</dt>
                <dd className="tabular-nums">{f.money(sum('PAYMENT_IN') + sum('INCOME') - sum('PAYMENT_OUT') - sum('EXPENSE'))}</dd>
              </div>
            </dl>
          </Section>
        </div>
      </>
    );
  }

  async function Invoices() {
    const status = INVOICE_FILTERS.includes(sp.status ?? '') ? sp.status : undefined;
    const invoices = await db.invoice.findMany({ where: status ? { status: status as never } : {}, orderBy: { issueDate: 'desc' }, take: 300 });
    return (
      <>
        <div className="mb-4 flex flex-wrap gap-2 text-xs">
          <Link href="/finance?tab=invoices" className={chip(!status)}>
            All
          </Link>
          {enumOptions(INVOICE_FILTERS).map((s) => (
            <Link key={s.value} href={`/finance?tab=invoices&status=${s.value}`} className={chip(status === s.value)}>
              {s.label}
            </Link>
          ))}
        </div>
        {invoices.length === 0 ? (
          <EmptyState title="No invoices here." />
        ) : (
          <Table head={['Number', 'Bill to', 'Issued', 'Due', { label: 'Total', right: true }, { label: 'Balance', right: true }, 'Status']}>
            {invoices.map((i) => (
              <tr key={i.id} className="hover:bg-slate-50">
                <td className={td}>
                  <Link className="font-medium hover:text-brand-700" href={`/finance/invoices/${i.id}`}>
                    {i.number}
                  </Link>
                </td>
                <td className={td}>{i.billToName}</td>
                <td className={`${td} whitespace-nowrap`}>{f.day(i.issueDate)}</td>
                <td className={`${td} whitespace-nowrap`}>{f.day(i.dueDate)}</td>
                <td className={tdNum}>{f.money(i.total)}</td>
                <td className={tdNum}>{i.status === 'CANCELLED' ? '—' : f.money(Number(i.total) - Number(i.amountPaid))}</td>
                <td className={td}>
                  <StatusBadge status={i.status} />
                </td>
              </tr>
            ))}
          </Table>
        )}
      </>
    );
  }

  async function Quotations() {
    const quotes = await db.quotation.findMany({ orderBy: { issueDate: 'desc' }, take: 300, include: { client: { select: { companyName: true } }, lead: { select: { name: true } } } });
    return quotes.length === 0 ? (
      <EmptyState title="No quotations yet.">Create one here or from a {org.terms.lead.one.toLowerCase()}&apos;s page.</EmptyState>
    ) : (
      <Table head={['Number', 'For', 'Date', 'Valid until', { label: 'Total', right: true }, 'Status']}>
        {quotes.map((q) => (
          <tr key={q.id} className="hover:bg-slate-50">
            <td className={td}>
              <Link className="font-medium hover:text-brand-700" href={`/finance/quotations/${q.id}`}>
                {q.number}
              </Link>
            </td>
            <td className={td}>{q.client?.companyName ?? q.lead?.name}</td>
            <td className={`${td} whitespace-nowrap`}>{f.day(q.issueDate)}</td>
            <td className={`${td} whitespace-nowrap ${q.validUntil < new Date() && ['DRAFT', 'SENT'].includes(q.status) ? 'text-rose-700' : ''}`}>{f.day(q.validUntil)}</td>
            <td className={tdNum}>{f.money(q.total)}</td>
            <td className={td}>
              <StatusBadge status={q.status} />
            </td>
          </tr>
        ))}
      </Table>
    );
  }

  async function Cashbook() {
    const month = /^\d{4}-\d{2}$/.test(sp.month ?? '') ? sp.month! : todayIso.slice(0, 7);
    const start = dateOnly(`${month}-01`);
    const next = addDays(start, 32);
    const end = dateOnly(`${next.toISOString().slice(0, 7)}-01`);
    const where: Prisma.CashEntryWhereInput = { date: { gte: start, lt: end } };
    const [entries, parties] = await Promise.all([
      db.cashEntry.findMany({ where, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], include: { party: { select: { name: true } } } }),
      manage ? db.party.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true } }) : [],
    ]);
    const inflow = entries.filter((e) => e.type === 'INCOME' || e.type === 'PAYMENT_IN').reduce((a, e) => a + Number(e.amount), 0);
    const outflow = entries.filter((e) => e.type === 'EXPENSE' || e.type === 'PAYMENT_OUT').reduce((a, e) => a + Number(e.amount), 0);
    const prev = addDays(start, -1).toISOString().slice(0, 7);
    return (
      <>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm">
            <Link className="btn-secondary px-2 py-1" href={`/finance?tab=cashbook&month=${prev}`} aria-label="Previous month">
              ←
            </Link>
            <span className="font-medium">{new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(start)}</span>
            <Link className="btn-secondary px-2 py-1" href={`/finance?tab=cashbook&month=${end.toISOString().slice(0, 7)}`} aria-label="Next month">
              →
            </Link>
          </div>
          <p className="text-sm">
            In <span className="font-medium text-emerald-700 tabular-nums">{f.money(inflow)}</span> · Out <span className="font-medium text-rose-700 tabular-nums">{f.money(outflow)}</span> · Net{' '}
            <span className="font-semibold tabular-nums">{f.money(inflow - outflow)}</span>
          </p>
        </div>
        {manage && (
          <QuickForm
            toggleLabel="New entry"
            action="/api/cash"
            submitLabel="Add entry"
            columns={3}
            fields={[
              { name: 'date', label: 'Date', type: 'date', required: true, defaultValue: todayIso },
              { name: 'type', label: 'Type', type: 'select', required: true, options: enumOptions(['EXPENSE', 'INCOME', 'PAYMENT_IN', 'PAYMENT_OUT']), defaultValue: 'EXPENSE' },
              { name: 'amount', label: 'Amount', type: 'money', required: true },
              { name: 'category', label: 'Category', required: true, placeholder: 'Rent, salaries, software…' },
              { name: 'method', label: 'Method', type: 'select', required: true, options: enumOptions(['UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE', 'CASH', 'OTHER']), defaultValue: 'UPI' },
              { name: 'partyId', label: 'Party', type: 'select', options: parties.map((p) => ({ value: p.id, label: p.name })) },
              { name: 'description', label: 'Description', required: true, wide: true },
              { name: 'reference', label: 'Reference' },
            ]}
          />
        )}
        {entries.length === 0 ? (
          <EmptyState title="No entries this month." />
        ) : (
          <Table head={['Date', 'Description', 'Category', 'Method', { label: 'In', right: true }, { label: 'Out', right: true }, '']}>
            {entries.map((e) => {
              const inflowRow = e.type === 'INCOME' || e.type === 'PAYMENT_IN';
              return (
                <tr key={e.id}>
                  <td className={`${td} whitespace-nowrap`}>{f.day(e.date)}</td>
                  <td className={td}>
                    {e.description}
                    {e.party && <span className="block text-xs text-slate-500">{e.party.name}</span>}
                  </td>
                  <td className={`${td} text-slate-600`}>{e.category}</td>
                  <td className={`${td} text-slate-600`}>{e.method.replace('_', ' ').toLowerCase()}</td>
                  <td className={`${tdNum} text-emerald-700`}>{inflowRow ? f.money(e.amount) : ''}</td>
                  <td className={`${tdNum} text-rose-700`}>{inflowRow ? '' : f.money(e.amount)}</td>
                  <td className={td}>
                    {manage && !['Invoice payment', 'Purchase payment'].includes(e.category) && (
                      <ActionButton small variant="link" url={`/api/cash/${e.id}`} method="DELETE" label="Delete" confirm="Delete this entry?" />
                    )}
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </>
    );
  }

  async function Purchases() {
    const bills = await db.purchaseBill.findMany({ orderBy: { billDate: 'desc' }, take: 300, include: { party: { select: { name: true } } } });
    return (
      <>
        {manage && (
          <Link className="btn-primary mb-4" href="/finance/purchases/new">
            New purchase bill
          </Link>
        )}
        {bills.length === 0 ? (
          <EmptyState title="No purchase bills yet." />
        ) : (
          <Table head={['Bill', 'Vendor', 'Date', { label: 'Total', right: true }, { label: 'Balance', right: true }, '']}>
            {bills.map((b) => {
              const balance = Number(b.total) - Number(b.amountPaid);
              return (
                <tr key={b.id}>
                  <td className={`${td} font-medium`}>{b.billNumber}</td>
                  <td className={td}>{b.party.name}</td>
                  <td className={`${td} whitespace-nowrap`}>{f.day(b.billDate)}</td>
                  <td className={tdNum}>{f.money(b.total)}</td>
                  <td className={`${tdNum} ${balance > 0 ? 'text-amber-700' : 'text-slate-500'}`}>{f.money(balance)}</td>
                  <td className={td}>{manage && balance > 0 && <PayBill id={b.id} balance={balance.toFixed(2)} />}</td>
                </tr>
              );
            })}
          </Table>
        )}
      </>
    );
  }

  function PayBill({ id, balance }: { id: string; balance: string }) {
    return <PromptButton url={`/api/purchases/${id}`} field="amount" method="PATCH" label="Record payment" prompt={`Amount paid today (balance ${balance})`} />;
  }

  async function Parties() {
    const parties = await db.party.findMany({ orderBy: { name: 'asc' }, include: { purchaseBills: { select: { total: true, amountPaid: true } } } });
    return (
      <>
        {manage && (
          <QuickForm
            toggleLabel="New party"
            action="/api/parties"
            submitLabel="Add party"
            columns={3}
            fields={[
              { name: 'name', label: 'Name', required: true },
              { name: 'type', label: 'Type', type: 'select', required: true, options: enumOptions(['VENDOR', 'CUSTOMER']), defaultValue: 'VENDOR' },
              { name: 'phone', label: 'Phone', type: 'tel' },
              { name: 'email', label: 'Email', type: 'email' },
              { name: 'taxId', label: 'GSTIN / tax no.' },
              { name: 'openingBalance', label: 'Opening balance', type: 'money' },
              { name: 'address', label: 'Address', type: 'textarea', wide: true },
            ]}
          />
        )}
        {parties.length === 0 ? (
          <EmptyState title="No parties yet.">Vendors you buy from and customers outside your client list.</EmptyState>
        ) : (
          <Table head={['Name', 'Type', 'Contact', 'GSTIN', { label: 'Payable', right: true }]}>
            {parties.map((p) => (
              <tr key={p.id}>
                <td className={`${td} font-medium`}>{p.name}</td>
                <td className={td}>{p.type.toLowerCase()}</td>
                <td className={`${td} text-slate-600`}>{p.phone ?? p.email}</td>
                <td className={`${td} text-slate-600`}>{p.taxId}</td>
                <td className={tdNum}>{f.money(Number(p.openingBalance) + p.purchaseBills.reduce((a, b) => a + Number(b.total) - Number(b.amountPaid), 0))}</td>
              </tr>
            ))}
          </Table>
        )}
      </>
    );
  }

  async function Catalogue() {
    const items = await db.catalogItem.findMany({ orderBy: { name: 'asc' } });
    const stockIn = await db.purchaseBillItem.groupBy({ by: ['catalogItemId'], where: { catalogItemId: { not: null } }, _sum: { quantity: true } });
    const stockOut = await db.lineItem.groupBy({ by: ['catalogItemId'], where: { catalogItemId: { not: null }, invoice: { status: { notIn: ['DRAFT', 'CANCELLED'] } } }, _sum: { quantity: true } });
    const qty = (rows: typeof stockIn, id: string) => Number(rows.find((r) => r.catalogItemId === id)?._sum.quantity ?? 0);
    return (
      <>
        {manage && (
          <QuickForm
            toggleLabel="New item"
            action="/api/catalog"
            submitLabel="Add item"
            columns={3}
            fields={[
              { name: 'name', label: 'Name', required: true },
              { name: 'unitPrice', label: 'Price', type: 'money', required: true },
              { name: 'taxRate', label: 'Tax %', type: 'number', defaultValue: org.taxSystem === 'NONE' ? 0 : 18 },
              { name: 'taxCode', label: org.taxSystem === 'GST_IN' ? 'HSN/SAC' : 'Code' },
              { name: 'unit', label: 'Unit', defaultValue: 'Nos' },
              { name: 'openingStock', label: 'Opening stock', type: 'number' },
              { name: 'trackStock', label: 'Track stock', type: 'checkbox' },
            ]}
          />
        )}
        {items.length === 0 ? (
          <EmptyState title="Catalogue is empty.">Saved products and services fill invoice lines in one click.</EmptyState>
        ) : (
          <Table head={['Item', 'Code', 'Unit', { label: 'Price', right: true }, { label: 'Tax', right: true }, { label: 'In stock', right: true }, '']}>
            {items.map((i) => (
              <tr key={i.id}>
                <td className={`${td} font-medium`}>{i.name}</td>
                <td className={`${td} text-slate-600`}>{i.taxCode}</td>
                <td className={`${td} text-slate-600`}>{i.unit}</td>
                <td className={tdNum}>{f.money(i.unitPrice)}</td>
                <td className={tdNum}>{Number(i.taxRate)}%</td>
                <td className={tdNum}>{i.trackStock ? Number(i.openingStock) + qty(stockIn, i.id) - qty(stockOut, i.id) : '—'}</td>
                <td className={td}>{manage && <ActionButton small variant="link" url={`/api/catalog/${i.id}`} method="DELETE" label="Remove" confirm="Remove this item?" />}</td>
              </tr>
            ))}
          </Table>
        )}
      </>
    );
  }
}

const chip = (active: boolean) => `rounded-full border px-3 py-1 font-medium ${active ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 bg-white text-slate-600'}`;
