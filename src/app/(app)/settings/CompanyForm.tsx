'use client';

import type { Organization } from '@prisma/client';
import { Feedback, useSave } from '@/components/useSave';
import { termsFor } from '@/lib/terminology';

const TAX_SYSTEMS = [
  { value: 'GST_IN', label: 'India GST (CGST/SGST/IGST)' },
  { value: 'VAT', label: 'VAT' },
  { value: 'SALES_TAX', label: 'Sales tax' },
  { value: 'NONE', label: 'No tax' },
];

export function CompanyForm({ org }: { org: Organization }) {
  const { run, pending, error, fieldErrors, saved } = useSave();
  const terms = termsFor(org.terminology);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const s = (k: string) => String(f.get(k) ?? '').trim();
    const orNull = (k: string) => s(k) || null;
    await run('/api/org', 'PATCH', {
      name: s('name'),
      email: orNull('email'),
      phone: orNull('phone'),
      website: orNull('website'),
      address: orNull('address'),
      country: s('country'),
      currency: s('currency'),
      timezone: s('timezone'),
      taxSystem: s('taxSystem'),
      taxId: orNull('taxId'),
      stateCode: orNull('stateCode'),
      docPrefix: s('docPrefix'),
      brandColor: s('brandColor'),
      logoUrl: orNull('logoUrl'),
      terminology: Object.fromEntries(
        (['lead', 'client', 'project', 'task'] as const).map((k) => [k, { one: s(`${k}.one`), many: s(`${k}.many`) }])
      ),
    });
  }

  const field = (name: string, label: string, value: string | null | undefined, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block">
      <span className="text-sm font-medium text-slate-700">{label}</span>
      <input name={name} defaultValue={value ?? ''} className="input mt-1" {...props} />
      {fieldErrors[name]?.[0] && <span className="text-xs text-rose-600">{fieldErrors[name][0]}</span>}
    </label>
  );

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <section className="card grid gap-4 p-6 sm:grid-cols-2">
        <h2 className="text-base font-semibold sm:col-span-2">Profile</h2>
        {field('name', 'Company name', org.name, { required: true })}
        {field('email', 'Email', org.email, { type: 'email' })}
        {field('phone', 'Phone', org.phone)}
        {field('website', 'Website', org.website, { type: 'url', placeholder: 'https://' })}
        <label className="block sm:col-span-2">
          <span className="text-sm font-medium text-slate-700">Address (printed on invoices)</span>
          <textarea name="address" defaultValue={org.address ?? ''} rows={2} className="input mt-1" />
        </label>
      </section>

      <section className="card grid gap-4 p-6 sm:grid-cols-3">
        <h2 className="text-base font-semibold sm:col-span-3">Region & tax</h2>
        {field('country', 'Country code', org.country, { maxLength: 2, placeholder: 'IN' })}
        {field('currency', 'Currency', org.currency, { maxLength: 3, placeholder: 'INR' })}
        {field('timezone', 'Time zone', org.timezone, { placeholder: 'Asia/Kolkata' })}
        <label className="block">
          <span className="text-sm font-medium text-slate-700">Tax system</span>
          <select name="taxSystem" defaultValue={org.taxSystem} className="input mt-1">
            {TAX_SYSTEMS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        {field('taxId', 'GSTIN / tax number', org.taxId)}
        {field('stateCode', 'GST state code', org.stateCode, { placeholder: 'e.g. 27', maxLength: 2 })}
        {field('docPrefix', 'Invoice number prefix (optional)', org.docPrefix, { placeholder: 'e.g. ACME' })}
      </section>

      <section className="card grid gap-4 p-6 sm:grid-cols-2">
        <h2 className="text-base font-semibold sm:col-span-2">Branding</h2>
        {field('logoUrl', 'Logo URL', org.logoUrl, { type: 'url' })}
        {field('brandColor', 'Brand colour', org.brandColor, { type: 'color', className: 'mt-1 h-10 w-20 rounded border border-slate-300' })}
      </section>

      <section className="card p-6">
        <h2 className="text-base font-semibold">What you call things</h2>
        <p className="mt-1 text-sm text-slate-500">These words appear across the app, e.g. “Enquiries” instead of “Leads”.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {(['lead', 'client', 'project', 'task'] as const).map((k) => (
            <div key={k} className="grid grid-cols-2 gap-2">
              {field(`${k}.one`, `${k[0].toUpperCase()}${k.slice(1)} (one)`, terms[k].one, { required: true })}
              {field(`${k}.many`, 'Plural', terms[k].many, { required: true })}
            </div>
          ))}
        </div>
      </section>

      <div className="flex items-center gap-4">
        <button className="btn-primary" disabled={pending}>
          {pending ? 'Saving…' : 'Save changes'}
        </button>
        <Feedback error={error} saved={saved} />
      </div>
    </form>
  );
}
