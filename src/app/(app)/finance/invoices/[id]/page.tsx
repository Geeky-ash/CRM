import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DocumentView } from '@/components/DocumentView';
import { ActionButton, QuickForm } from '@/components/forms';
import { PageHeader } from '@/components/PageHeader';
import { PrintButton } from '@/components/PrintButton';
import { BackLink, Section, StatusBadge } from '@/components/ui';
import { requireModule } from '@/lib/auth';
import { localDateString } from '@/lib/dates';
import { sellerFor, taxLabelFor } from '@/lib/doc-props';
import { amountInWords } from '@/lib/finance';
import { can, enumOptions, formatters } from '@/lib/page';
import type { TaxLine } from '@/lib/tax';

export const metadata = { title: 'Invoice' };

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const auth = await requireModule('/finance');
  const { db, org } = auth;
  const { id } = await params;
  const f = formatters(org);
  const inv = await db.invoice.findFirst({
    where: { id },
    include: {
      items: { orderBy: { sortOrder: 'asc' } },
      payments: { orderBy: { paidOn: 'asc' } },
      project: { select: { id: true, title: true } },
      quotation: { select: { id: true, number: true } },
    },
  });
  if (!inv) notFound();
  const manage = can(auth, 'finance.manage');
  const balance = Number(inv.total) - Number(inv.amountPaid);
  const seller = await sellerFor(org);

  return (
    <>
      <BackLink href="/finance?tab=invoices" label="Invoices" />
      <PageHeader
        title={`Invoice ${inv.number}`}
        description={[inv.billToName, inv.project?.title, inv.quotation && `from ${inv.quotation.number}`].filter(Boolean).join(' · ')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={inv.status} />
            <PrintButton />
            {manage && inv.status === 'DRAFT' && <ActionButton url={`/api/invoices/${inv.id}`} method="PATCH" body={{ action: 'issue' }} label="Issue invoice" variant="primary" />}
            {manage && Number(inv.amountPaid) === 0 && inv.status !== 'CANCELLED' && (
              <ActionButton url={`/api/invoices/${inv.id}`} method="PATCH" body={{ action: 'cancel' }} label="Cancel" variant="danger" confirm="Cancel this invoice? Its number stays used." />
            )}
          </div>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
        <DocumentView
          title={org.taxSystem === 'GST_IN' && inv.taxTotal.gt(0) ? 'Tax invoice' : 'Invoice'}
          number={inv.number}
          seller={seller}
          buyer={{ name: inv.billToName, address: inv.billToAddress, taxId: inv.billToTaxId }}
          meta={[
            { label: 'Issued', value: f.day(inv.issueDate) },
            { label: 'Due', value: f.day(inv.dueDate) },
          ]}
          items={inv.items}
          subtotal={inv.subtotal}
          discount={inv.discount}
          breakdown={inv.taxBreakdown as unknown as TaxLine[]}
          total={inv.total}
          paid={inv.amountPaid}
          words={amountInWords(Number(inv.total), inv.currency)}
          money={f.money}
          showTax={org.taxSystem !== 'NONE'}
          taxLabel={taxLabelFor(org)}
        />

        <div className="space-y-6">
          <Section title="Payments">
            <p className="mb-3 text-sm">
              Balance due <span className={`font-semibold tabular-nums ${balance > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>{f.money(balance)}</span>
            </p>
            {inv.payments.length > 0 && (
              <ul className="mb-4 space-y-2 text-sm">
                {inv.payments.map((p) => (
                  <li key={p.id} className="flex justify-between gap-2">
                    <span>
                      <span className="font-medium">{p.receiptNo}</span>
                      <span className="block text-xs text-slate-500">
                        {f.day(p.paidOn)} · {p.method.replace('_', ' ').toLowerCase()}
                        {p.reference && ` · ${p.reference}`}
                      </span>
                    </span>
                    <span className="tabular-nums">{f.money(p.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
            {manage && balance > 0 && inv.status !== 'DRAFT' && inv.status !== 'CANCELLED' && (
              <QuickForm
                action={`/api/invoices/${inv.id}/payments`}
                columns={1}
                submitLabel="Record payment"
                fields={[
                  { name: 'amount', label: 'Amount', type: 'money', required: true, defaultValue: balance.toFixed(2) },
                  { name: 'paidOn', label: 'Paid on', type: 'date', required: true, defaultValue: localDateString(new Date(), org.timezone) },
                  { name: 'method', label: 'Method', type: 'select', required: true, options: enumOptions(['UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE', 'CASH', 'OTHER']), defaultValue: 'UPI' },
                  { name: 'reference', label: 'Reference (UTR, cheque no.)' },
                ]}
              />
            )}
            {inv.status === 'DRAFT' && <p className="text-sm text-slate-500">Issue the invoice to record payments.</p>}
          </Section>
          {inv.project && (
            <Section title="Linked">
              <Link className="text-sm text-brand-700 hover:underline" href={`/projects/${inv.project.id}`}>
                {inv.project.title}
              </Link>
            </Section>
          )}
        </div>
      </div>
    </>
  );
}
