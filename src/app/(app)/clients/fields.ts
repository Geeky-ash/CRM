import type { FieldSpec, Option } from '@/components/forms';
import { isoDay } from '@/lib/page';

type ClientLike = {
  companyName?: string;
  contactName?: string;
  email?: string | null;
  phone?: string | null;
  taxId?: string | null;
  billingAddress?: string | null;
  industry?: string | null;
  accountManagerId?: string | null;
  domainName?: string | null;
  domainRenewalDate?: Date | null;
  notes?: string | null;
};

export function clientFields(staff: Option[], c: ClientLike = {}): FieldSpec[] {
  return [
    { name: 'companyName', label: 'Company or name', required: true, defaultValue: c.companyName },
    { name: 'contactName', label: 'Contact person', required: true, defaultValue: c.contactName },
    { name: 'phone', label: 'Phone', type: 'tel', defaultValue: c.phone },
    { name: 'email', label: 'Email', type: 'email', defaultValue: c.email, hint: 'Used for invoices and the portal login.' },
    { name: 'taxId', label: 'GSTIN / tax number', defaultValue: c.taxId, hint: 'Decides CGST+SGST or IGST on invoices.' },
    { name: 'industry', label: 'Industry', defaultValue: c.industry },
    ...(staff.length ? [{ name: 'accountManagerId', label: 'Account manager', type: 'select' as const, options: staff, defaultValue: c.accountManagerId }] : []),
    { name: 'domainName', label: 'Domain', defaultValue: c.domainName },
    { name: 'domainRenewalDate', label: 'Domain renewal', type: 'date', defaultValue: isoDay(c.domainRenewalDate) },
    { name: 'billingAddress', label: 'Billing address', type: 'textarea', wide: true, defaultValue: c.billingAddress },
    { name: 'notes', label: 'Notes', type: 'textarea', wide: true, defaultValue: c.notes },
  ];
}
