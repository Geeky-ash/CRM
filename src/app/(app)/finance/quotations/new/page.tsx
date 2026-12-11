import { redirect } from 'next/navigation';
import { DocumentEditor } from '@/components/DocumentEditor';
import { PageHeader } from '@/components/PageHeader';
import { BackLink } from '@/components/ui';
import { requireModule } from '@/lib/auth';
import { can } from '@/lib/page';
import { editorBase } from '../../editor-props';

export const metadata = { title: 'New quotation' };

export default async function NewQuotationPage({ searchParams }: { searchParams: Promise<{ clientId?: string; leadId?: string }> }) {
  const auth = await requireModule('/finance');
  if (!can(auth, 'finance.manage')) redirect('/finance');
  const { db, org } = auth;
  const sp = await searchParams;
  const base = await editorBase(auth);
  const [clients, lead] = await Promise.all([
    db.client.findMany({ orderBy: { companyName: 'asc' }, select: { id: true, companyName: true, stateCode: true }, take: 2000 }),
    sp.leadId ? db.lead.findFirst({ where: { id: sp.leadId }, select: { id: true, name: true, clientId: true, requirements: true, dealValue: true } }) : null,
  ]);

  return (
    <>
      <BackLink href={lead ? `/leads/${lead.id}` : '/finance?tab=quotations'} label={lead ? lead.name : 'Quotations'} />
      <PageHeader title="New quotation" description={lead ? `For ${org.terms.lead.one.toLowerCase()} ${lead.name}.` : undefined} />
      <DocumentEditor
        {...base}
        action="/api/quotations"
        redirectTo="/finance/quotations/:id"
        extra={lead ? { leadId: lead.id } : undefined}
        initialBuyer={lead?.clientId ?? sp.clientId}
        buyerStates={Object.fromEntries(clients.map((c) => [c.id, c.stateCode]))}
        initialLines={
          lead && Number(lead.dealValue) > 0
            ? [{ description: lead.requirements?.slice(0, 200) || 'Services', taxCode: '', quantity: '1', unitPrice: lead.dealValue.toString(), taxRate: base.defaultRate }]
            : undefined
        }
        showDiscount
        submitLabel="Save quotation"
        fields={[
          {
            name: 'clientId',
            label: org.terms.client.one,
            type: 'select',
            required: !lead,
            options: clients.map((c) => ({ value: c.id, label: c.companyName })),
            defaultValue: lead?.clientId ?? sp.clientId,
            hint: lead ? 'Optional while it is still a lead.' : undefined,
          },
          { name: 'issueDate', label: 'Date', type: 'date' },
          { name: 'validUntil', label: 'Valid until', type: 'date', hint: 'Blank: 15 days.' },
          { name: 'notes', label: 'Terms and notes', type: 'textarea', wide: true },
        ]}
      />
    </>
  );
}
