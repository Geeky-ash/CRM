import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DocumentView } from '@/components/DocumentView';
import { ActionButton } from '@/components/forms';
import { PageHeader } from '@/components/PageHeader';
import { PrintButton } from '@/components/PrintButton';
import { BackLink, StatusBadge } from '@/components/ui';
import { requireModule } from '@/lib/auth';
import { sellerFor, taxLabelFor } from '@/lib/doc-props';
import { amountInWords } from '@/lib/finance';
import { can, formatters } from '@/lib/page';
import type { TaxLine } from '@/lib/tax';

export const metadata = { title: 'Quotation' };

export default async function QuotationPage({ params }: { params: Promise<{ id: string }> }) {
  const auth = await requireModule('/finance');
  const { db, org } = auth;
  const { id } = await params;
  const f = formatters(org);
  const q = await db.quotation.findFirst({
    where: { id },
    include: { items: { orderBy: { sortOrder: 'asc' } }, client: true, lead: { select: { id: true, name: true, company: true, clientId: true } }, invoices: { select: { id: true, number: true } } },
  });
  if (!q) notFound();
  const manage = can(auth, 'finance.manage');
  const seller = await sellerFor(org);
  const buyer = q.client ? { name: q.client.companyName, address: q.client.billingAddress, taxId: q.client.taxId } : { name: q.lead?.company || q.lead?.name || '—' };
  const status = (s: string, label: string, variant: 'primary' | 'secondary' | 'danger' = 'secondary') => (
    <ActionButton url={`/api/quotations/${q.id}`} method="PATCH" body={{ status: s }} label={label} variant={variant} />
  );

  return (
    <>
      <BackLink href="/finance?tab=quotations" label="Quotations" />
      <PageHeader
        title={`Quotation ${q.number}`}
        description={buyer.name}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={q.status} />
            <PrintButton />
            {manage && q.status === 'DRAFT' && status('SENT', 'Mark sent')}
            {manage && ['DRAFT', 'SENT'].includes(q.status) && status('ACCEPTED', 'Accepted')}
            {manage && ['DRAFT', 'SENT', 'ACCEPTED'].includes(q.status) && status('DECLINED', 'Declined', 'danger')}
            {manage && q.status !== 'CONVERTED' && (q.clientId || q.lead?.clientId) && (
              <ActionButton url={`/api/quotations/${q.id}/convert`} label="Make invoice" variant="primary" redirectTo="/finance/invoices/:id" />
            )}
          </div>
        }
      />
      {q.lead && !q.clientId && !q.lead.clientId && (
        <p className="mb-4 text-sm text-slate-600">
          To invoice this, first convert{' '}
          <Link className="font-medium text-brand-700 hover:underline" href={`/leads/${q.lead.id}`}>
            {q.lead.name}
          </Link>{' '}
          to a {org.terms.client.one.toLowerCase()}.
        </p>
      )}
      {q.invoices.length > 0 && (
        <p className="mb-4 text-sm">
          Invoiced as{' '}
          {q.invoices.map((i) => (
            <Link key={i.id} className="font-medium text-brand-700 hover:underline" href={`/finance/invoices/${i.id}`}>
              {i.number}
            </Link>
          ))}
        </p>
      )}
      <DocumentView
        title="Quotation"
        number={q.number}
        seller={seller}
        buyer={buyer}
        meta={[
          { label: 'Date', value: f.day(q.issueDate) },
          { label: 'Valid until', value: f.day(q.validUntil) },
        ]}
        items={q.items}
        subtotal={q.subtotal}
        discount={q.discount}
        breakdown={q.taxBreakdown as unknown as TaxLine[]}
        total={q.total}
        words={amountInWords(Number(q.total), q.currency)}
        notes={q.notes}
        money={f.money}
        showTax={org.taxSystem !== 'NONE'}
        taxLabel={taxLabelFor(org)}
      />
    </>
  );
}
