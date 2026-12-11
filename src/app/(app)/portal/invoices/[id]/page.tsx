import { notFound } from 'next/navigation';
import { DocumentView } from '@/components/DocumentView';
import { PageHeader } from '@/components/PageHeader';
import { PrintButton } from '@/components/PrintButton';
import { BackLink, Section, StatusBadge, Table, td, tdNum } from '@/components/ui';
import { requireModule } from '@/lib/auth';
import { sellerFor, taxLabelFor } from '@/lib/doc-props';
import { amountInWords } from '@/lib/finance';
import { formatters } from '@/lib/page';
import { requirePortalClient } from '@/lib/portal';
import type { TaxLine } from '@/lib/tax';

export const metadata = { title: 'Invoice' };

export default async function PortalInvoice({ params }: { params: Promise<{ id: string }> }) {
  const auth = await requireModule('/portal');
  const client = await requirePortalClient(auth);
  const { db, org } = auth;
  const { id } = await params;
  const f = formatters(org);
  const inv = await db.invoice.findFirst({
    where: { id, clientId: client.id, status: { not: 'DRAFT' } },
    include: { items: { orderBy: { sortOrder: 'asc' } }, payments: { orderBy: { paidOn: 'asc' } }, project: { select: { title: true } } },
  });
  if (!inv) notFound();
  const seller = await sellerFor(org);

  return (
    <>
      <BackLink href="/portal?tab=invoices" label="Invoices" />
      <PageHeader
        title={`Invoice ${inv.number}`}
        description={inv.project?.title}
        actions={
          <div className="flex items-center gap-2">
            <StatusBadge status={inv.status} />
            <PrintButton />
          </div>
        }
      />
      <div className="space-y-6">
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
        {inv.payments.length > 0 && (
          <div className="mx-auto max-w-4xl print:hidden">
            <Section title="Payments received">
              <Table head={['Date', 'Receipt', 'Method', { label: 'Amount', right: true }]}>
                {inv.payments.map((p) => (
                  <tr key={p.id}>
                    <td className={td}>{f.day(p.paidOn)}</td>
                    <td className={td}>{p.receiptNo}</td>
                    <td className={td}>{p.method.toLowerCase().replace('_', ' ')}</td>
                    <td className={tdNum}>{f.money(p.amount)}</td>
                  </tr>
                ))}
              </Table>
            </Section>
          </div>
        )}
      </div>
    </>
  );
}
