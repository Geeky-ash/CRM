import Link from 'next/link';
import { redirect } from 'next/navigation';
import { DocumentEditor } from '@/components/DocumentEditor';
import { PageHeader } from '@/components/PageHeader';
import { BackLink } from '@/components/ui';
import { requireModule } from '@/lib/auth';
import { can } from '@/lib/page';
import { editorBase } from '../../editor-props';

export const metadata = { title: 'New purchase bill' };

export default async function NewPurchasePage() {
  const auth = await requireModule('/finance');
  if (!can(auth, 'finance.manage')) redirect('/finance');
  const base = await editorBase(auth);
  const vendors = await auth.db.party.findMany({ where: { type: 'VENDOR' }, orderBy: { name: 'asc' }, select: { id: true, name: true, taxId: true } });
  return (
    <>
      <BackLink href="/finance?tab=purchases" label="Purchases" />
      <PageHeader title="New purchase bill" description="Record a bill you received from a vendor." />
      {vendors.length === 0 ? (
        <p className="text-sm text-slate-600">
          Add a vendor first in{' '}
          <Link className="font-medium text-brand-700 hover:underline" href="/finance?tab=parties">
            Parties
          </Link>
          .
        </p>
      ) : (
        <DocumentEditor
          {...base}
          action="/api/purchases"
          redirectTo="/finance?tab=purchases"
          buyerStates={Object.fromEntries(vendors.map((v) => [v.id, v.taxId && /^\d{2}/.test(v.taxId) ? v.taxId.slice(0, 2) : null]))}
          submitLabel="Save bill"
          fields={[
            { name: 'partyId', label: 'Vendor', type: 'select', required: true, options: vendors.map((v) => ({ value: v.id, label: v.name })) },
            { name: 'billNumber', label: 'Bill number', required: true },
            { name: 'billDate', label: 'Bill date', type: 'date', required: true },
            { name: 'notes', label: 'Notes', type: 'textarea', wide: true },
          ]}
        />
      )}
    </>
  );
}
