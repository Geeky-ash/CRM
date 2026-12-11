'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { FieldInput, type FieldSpec } from '@/components/forms';
import { Feedback, useSave } from '@/components/useSave';

export interface CatalogOption {
  id: string;
  name: string;
  taxCode: string | null;
  unitPrice: string;
  taxRate: string;
}

export interface DraftLine {
  description: string;
  taxCode: string;
  quantity: string;
  unitPrice: string;
  taxRate: string;
  catalogItemId?: string;
}

const blank = (rate: string): DraftLine => ({ description: '', taxCode: '', quantity: '1', unitPrice: '', taxRate: rate });

/**
 * Line-item editor for invoices, quotations and purchase bills. The preview mirrors the server's
 * maths (GST split by state); the server recomputes everything on save.
 */
export function DocumentEditor(props: {
  action: string;
  method?: string;
  /** Header fields (client, dates...) shown above the lines. */
  fields: FieldSpec[];
  extra?: Record<string, unknown>;
  initialLines?: DraftLine[];
  catalog: CatalogOption[];
  currency: string;
  locale: string;
  taxSystem: 'GST_IN' | 'VAT' | 'SALES_TAX' | 'NONE';
  /** Seller's state code, and each selectable buyer's, to preview CGST+SGST or IGST. */
  sellerState?: string | null;
  buyerStates?: Record<string, string | null>;
  initialBuyer?: string;
  defaultRate: string;
  showDiscount?: boolean;
  initialDiscount?: string;
  submitLabel: string;
  secondaryLabel?: string;
  redirectTo: string;
}) {
  const router = useRouter();
  const { run, pending, error, fieldErrors } = useSave();
  const [lines, setLines] = useState<DraftLine[]>(props.initialLines?.length ? props.initialLines : [blank(props.defaultRate)]);
  const [discount, setDiscount] = useState(props.initialDiscount ?? '');
  const [buyer, setBuyer] = useState(props.initialBuyer ?? '');
  const buyerState = props.buyerStates?.[buyer];
  const intraState = !props.sellerState || !buyerState || props.sellerState === buyerState;
  const money = (n: number) => new Intl.NumberFormat(props.locale, { style: 'currency', currency: props.currency }).format(n);
  const noTax = props.taxSystem === 'NONE';

  const totals = useMemo(() => {
    const amounts = lines.map((l) => Math.round((Number(l.quantity) || 0) * (Number(l.unitPrice) || 0) * 100) / 100);
    const subtotal = amounts.reduce((a, b) => a + b, 0);
    const disc = Math.min(Number(discount) || 0, subtotal);
    let tax = 0;
    const byRate = new Map<number, number>();
    if (!noTax && subtotal > 0)
      lines.forEach((l, i) => {
        const taxable = amounts[i] - disc * (amounts[i] / subtotal);
        const t = Math.round(((taxable * (Number(l.taxRate) || 0)) / 100) * 100) / 100;
        tax += t;
        byRate.set(Number(l.taxRate) || 0, (byRate.get(Number(l.taxRate) || 0) ?? 0) + t);
      });
    return { subtotal, disc, tax, byRate, total: subtotal - disc + tax };
  }, [lines, discount, noTax]);

  const set = (i: number, patch: Partial<DraftLine>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  async function submit(e: React.FormEvent<HTMLFormElement>, flag?: boolean) {
    e.preventDefault();
    const form = (e.currentTarget as HTMLFormElement) ?? null;
    const data = new FormData(form);
    const header: Record<string, unknown> = {};
    for (const f of props.fields) header[f.name] = f.type === 'checkbox' ? data.get(f.name) === 'on' : (data.get(f.name) ?? undefined);
    const body = {
      ...header,
      ...props.extra,
      ...(props.showDiscount ? { discount } : {}),
      ...(flag !== undefined ? { issue: flag } : {}),
      items: lines
        .filter((l) => l.description.trim() || Number(l.unitPrice))
        .map((l) => ({ description: l.description, taxCode: l.taxCode, quantity: l.quantity, unitPrice: l.unitPrice, taxRate: noTax ? 0 : l.taxRate, catalogItemId: l.catalogItemId || undefined })),
    };
    const result = await run<{ id: string }>(props.action, props.method ?? 'POST', body);
    if (result) router.push(props.redirectTo.replace(':id', result.id));
  }

  const lineError = Object.entries(fieldErrors).find(([k]) => k === 'items')?.[1]?.[0];

  return (
    <form
      onSubmit={(e) => submit(e, props.secondaryLabel ? true : undefined)}
      onChange={(e) => {
        const t = e.target as unknown as HTMLSelectElement;
        if (t.name === 'clientId' || t.name === 'partyId') setBuyer(t.value);
      }}
      className="space-y-6"
    >
      <div className="card grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
        {props.fields.map((f) => (
          <FieldInput key={f.name} field={f} error={fieldErrors[f.name]?.[0]} />
        ))}
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2">Item</th>
              <th className="w-28 px-3 py-2">{props.taxSystem === 'GST_IN' ? 'HSN/SAC' : 'Code'}</th>
              <th className="w-20 px-3 py-2">Qty</th>
              <th className="w-32 px-3 py-2">Rate</th>
              {!noTax && <th className="w-20 px-3 py-2">Tax %</th>}
              <th className="w-32 px-3 py-2 text-right">Amount</th>
              <th className="w-10 px-3 py-2">
                <span className="sr-only">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lines.map((l, i) => (
              <tr key={i} className="align-top">
                <td className="px-3 py-2">
                  <input
                    className="input"
                    aria-label={`Line ${i + 1} description`}
                    value={l.description}
                    list="catalog-options"
                    placeholder="Describe the item or pick from catalogue"
                    onChange={(e) => {
                      const hit = props.catalog.find((c) => c.name === e.target.value);
                      set(i, hit ? { description: hit.name, taxCode: hit.taxCode ?? '', unitPrice: hit.unitPrice, taxRate: hit.taxRate, catalogItemId: hit.id } : { description: e.target.value, catalogItemId: undefined });
                    }}
                  />
                </td>
                <td className="px-3 py-2">
                  <input className="input" aria-label={`Line ${i + 1} code`} value={l.taxCode} onChange={(e) => set(i, { taxCode: e.target.value })} />
                </td>
                <td className="px-3 py-2">
                  <input className="input" inputMode="decimal" aria-label={`Line ${i + 1} quantity`} value={l.quantity} onChange={(e) => set(i, { quantity: e.target.value })} />
                </td>
                <td className="px-3 py-2">
                  <input className="input" inputMode="decimal" aria-label={`Line ${i + 1} rate`} value={l.unitPrice} onChange={(e) => set(i, { unitPrice: e.target.value })} />
                </td>
                {!noTax && (
                  <td className="px-3 py-2">
                    <input className="input" inputMode="decimal" aria-label={`Line ${i + 1} tax rate`} value={l.taxRate} onChange={(e) => set(i, { taxRate: e.target.value })} />
                  </td>
                )}
                <td className="px-3 py-2 pt-4 text-right tabular-nums">{money((Number(l.quantity) || 0) * (Number(l.unitPrice) || 0))}</td>
                <td className="px-3 py-2 pt-3">
                  <button type="button" className="rounded p-1 text-slate-400 hover:text-rose-600 disabled:opacity-30" disabled={lines.length === 1} aria-label={`Remove line ${i + 1}`} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <datalist id="catalog-options">
          {props.catalog.map((c) => (
            <option key={c.id} value={c.name} />
          ))}
        </datalist>
        <div className="flex flex-wrap items-start justify-between gap-6 border-t border-slate-100 p-4">
          <div>
            <button type="button" className="btn-secondary" onClick={() => setLines((ls) => [...ls, blank(props.defaultRate)])}>
              <Plus className="h-4 w-4" aria-hidden /> Add line
            </button>
            {lineError && <p className="mt-2 text-sm text-rose-600">{lineError}</p>}
          </div>
          <dl className="w-72 space-y-1 text-sm">
            <div className="flex justify-between">
              <dt className="text-slate-500">Subtotal</dt>
              <dd className="tabular-nums">{money(totals.subtotal)}</dd>
            </div>
            {props.showDiscount && (
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">
                  <label htmlFor="doc-discount">Discount</label>
                </dt>
                <dd>
                  <input id="doc-discount" className="input w-32 py-1 text-right" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0" />
                </dd>
              </div>
            )}
            {[...totals.byRate.entries()]
              .filter(([, v]) => v > 0)
              .map(([rate, v]) =>
                props.taxSystem === 'GST_IN' && intraState ? (
                  <div key={rate} className="text-slate-600">
                    <div className="flex justify-between">
                      <dt>CGST {rate / 2}%</dt>
                      <dd className="tabular-nums">{money(v / 2)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>SGST {rate / 2}%</dt>
                      <dd className="tabular-nums">{money(v / 2)}</dd>
                    </div>
                  </div>
                ) : (
                  <div key={rate} className="flex justify-between text-slate-600">
                    <dt>
                      {props.taxSystem === 'GST_IN' ? 'IGST' : props.taxSystem === 'VAT' ? 'VAT' : 'Tax'} {rate}%
                    </dt>
                    <dd className="tabular-nums">{money(v)}</dd>
                  </div>
                )
              )}
            <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold">
              <dt>Total</dt>
              <dd className="tabular-nums">{money(totals.total)}</dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {props.secondaryLabel ? (
          <>
            <button className="btn-primary" disabled={pending}>
              {pending ? 'Saving…' : props.submitLabel}
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={pending}
              onClick={(e) => {
                const form = (e.currentTarget as HTMLButtonElement).form!;
                submit({ preventDefault() {}, currentTarget: form } as unknown as React.FormEvent<HTMLFormElement>, false);
              }}
            >
              {props.secondaryLabel}
            </button>
          </>
        ) : (
          <button className="btn-primary" disabled={pending}>
            {pending ? 'Saving…' : props.submitLabel}
          </button>
        )}
        <Feedback error={error} saved={false} />
      </div>
    </form>
  );
}
