import { notFound, redirect } from 'next/navigation';
import { DocumentEditor, type DraftLine } from '@/components/DocumentEditor';
import { PageHeader } from '@/components/PageHeader';
import { BackLink } from '@/components/ui';
import { requireModule } from '@/lib/auth';
import { can, enumOptions } from '@/lib/page';
import { editorBase } from '../../editor-props';

export const metadata = { title: 'New invoice' };

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<{ clientId?: string; milestoneId?: string; projectId?: string }> }) {
  const auth = await requireModule('/finance');
  if (!can(auth, 'finance.manage')) redirect('/finance');
  const { db } = auth;
  const sp = await searchParams;
  const base = await editorBase(auth);

  const milestone = sp.milestoneId ? await db.milestone.findFirst({ where: { id: sp.milestoneId }, include: { project: true } }) : null;
  if (sp.milestoneId && !milestone) notFound();
  const clientId = milestone?.project.clientId ?? sp.clientId;
  const clients = await db.client.findMany({ orderBy: { companyName: 'asc' }, select: { id: true, companyName: true, stateCode: true }, take: 2000 });
  const projects = clientId ? await db.project.findMany({ where: { clientId }, select: { id: true, title: true } }) : [];

  const lines: DraftLine[] | undefined = milestone
    ? [{ description: `${milestone.project.title}: ${milestone.title}`, taxCode: '', quantity: '1', unitPrice: milestone.amount.toString(), taxRate: base.defaultRate }]
    : undefined;

  return (
    <>
      <BackLink href="/finance?tab=invoices" label="Invoices" />
      <PageHeader title="New invoice" description={milestone ? `Bills milestone “${milestone.title}” of ${milestone.project.title}.` : 'Lines, tax and totals are checked again when you save.'} />
      {clients.length === 0 ? (
        <p className="text-sm text-slate-600">Add a {auth.org.terms.client.one.toLowerCase()} first.</p>
      ) : (
        <DocumentEditor
          {...base}
          action="/api/invoices"
          redirectTo="/finance/invoices/:id"
          initialLines={lines}
          initialBuyer={clientId}
          buyerStates={Object.fromEntries(clients.map((c) => [c.id, c.stateCode]))}
          extra={milestone ? { milestoneId: milestone.id } : undefined}
          showDiscount
          submitLabel="Save and issue"
          secondaryLabel="Save as draft"
          fields={[
            { name: 'clientId', label: auth.org.terms.client.one, type: 'select', required: true, options: clients.map((c) => ({ value: c.id, label: c.companyName })), defaultValue: clientId },
            ...(milestone ? [] : [{ name: 'projectId', label: auth.org.terms.project.one, type: 'select' as const, options: projects.map((p) => ({ value: p.id, label: p.title })), defaultValue: sp.projectId }]),
            ...(milestone ? [] : [{ name: 'billingType', label: 'Type', type: 'select' as const, required: true, options: enumOptions(['STANDARD', 'ADVANCE', 'FINAL']), defaultValue: 'STANDARD' }]),
            { name: 'issueDate', label: 'Issue date', type: 'date' },
            { name: 'dueDate', label: 'Due date', type: 'date', hint: 'Blank: your payment terms from Settings.' },
          ]}
        />
      )}
    </>
  );
}
