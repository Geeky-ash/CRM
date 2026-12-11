import type { TaxLine } from '@/lib/tax';

type Num = { toString(): string };

export interface DocViewProps {
  title: string;
  number: string;
  seller: { name: string; address?: string | null; taxId?: string | null; phone?: string | null; email?: string | null; logoUrl?: string | null };
  buyer: { name: string; address?: string | null; taxId?: string | null };
  meta: { label: string; value: string }[];
  items: { description: string; taxCode: string | null; quantity: Num; unitPrice: Num; taxRate: Num; amount: Num }[];
  subtotal: Num;
  discount: Num;
  breakdown: TaxLine[];
  total: Num;
  paid?: Num;
  words?: string;
  notes?: string | null;
  money: (v: Num) => string;
  showTax: boolean;
  taxLabel: string;
}

/** A printable invoice or quotation. Print styles hide the app chrome (see globals.css). */
export function DocumentView(p: DocViewProps) {
  return (
    <article className="doc-print card mx-auto max-w-4xl p-6 text-sm sm:p-10" aria-label={`${p.title} ${p.number}`}>
      <header className="flex flex-wrap items-start justify-between gap-6 border-b border-slate-200 pb-6">
        <div>
          {p.seller.logoUrl && <img src={p.seller.logoUrl} alt="" className="mb-3 h-10 w-auto" />}
          <p className="text-lg font-semibold">{p.seller.name}</p>
          {p.seller.address && <p className="mt-1 max-w-xs whitespace-pre-line text-slate-600">{p.seller.address}</p>}
          <p className="mt-1 text-slate-600">{[p.seller.phone, p.seller.email].filter(Boolean).join(' · ')}</p>
          {p.seller.taxId && <p className="mt-1 text-slate-600">{p.taxLabel}: {p.seller.taxId}</p>}
        </div>
        <div className="text-right">
          <p className="text-2xl font-semibold tracking-tight uppercase">{p.title}</p>
          <p className="mt-1 font-medium tabular-nums">{p.number}</p>
          <dl className="mt-3 space-y-0.5 text-slate-600">
            {p.meta.map((m) => (
              <div key={m.label} className="flex justify-end gap-3">
                <dt>{m.label}</dt>
                <dd className="font-medium text-slate-800">{m.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </header>

      <section className="py-6">
        <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">Bill to</p>
        <p className="mt-1 font-semibold">{p.buyer.name}</p>
        {p.buyer.address && <p className="max-w-sm whitespace-pre-line text-slate-600">{p.buyer.address}</p>}
        {p.buyer.taxId && <p className="text-slate-600">{p.taxLabel}: {p.buyer.taxId}</p>}
      </section>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px]">
          <thead className="border-y border-slate-200 text-left text-xs tracking-wide text-slate-500 uppercase">
            <tr>
              <th className="py-2 pr-2">#</th>
              <th className="py-2 pr-2">Item</th>
              {p.showTax && <th className="py-2 pr-2">HSN/SAC</th>}
              <th className="py-2 pr-2 text-right">Qty</th>
              <th className="py-2 pr-2 text-right">Rate</th>
              {p.showTax && <th className="py-2 pr-2 text-right">Tax</th>}
              <th className="py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {p.items.map((i, n) => (
              <tr key={n}>
                <td className="py-2 pr-2 text-slate-500">{n + 1}</td>
                <td className="py-2 pr-2">{i.description}</td>
                {p.showTax && <td className="py-2 pr-2 text-slate-600">{i.taxCode}</td>}
                <td className="py-2 pr-2 text-right tabular-nums">{Number(i.quantity.toString())}</td>
                <td className="py-2 pr-2 text-right tabular-nums">{p.money(i.unitPrice)}</td>
                {p.showTax && <td className="py-2 pr-2 text-right tabular-nums">{Number(i.taxRate.toString())}%</td>}
                <td className="py-2 text-right tabular-nums">{p.money(i.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-6 flex flex-wrap items-start justify-between gap-6 border-t border-slate-200 pt-4">
        <div className="max-w-sm space-y-3 text-slate-600">
          {p.words && <p className="font-medium text-slate-800">{p.words}</p>}
          {p.notes && <p className="whitespace-pre-wrap">{p.notes}</p>}
        </div>
        <dl className="w-72 space-y-1">
          <Row label="Subtotal" value={p.money(p.subtotal)} />
          {Number(p.discount.toString()) > 0 && <Row label="Discount" value={`− ${p.money(p.discount)}`} />}
          {p.breakdown.map((t) => (
            <Row key={t.name + t.rate} label={`${t.name} ${Number(t.rate)}%`} value={p.money(t.amount)} />
          ))}
          <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold">
            <dt>Total</dt>
            <dd className="tabular-nums">{p.money(p.total)}</dd>
          </div>
          {p.paid !== undefined && Number(p.paid.toString()) > 0 && (
            <>
              <Row label="Paid" value={p.money(p.paid)} />
              <div className="flex justify-between font-semibold">
                <dt>Balance due</dt>
                <dd className="tabular-nums">{p.money(Number(p.total.toString()) - Number(p.paid.toString()))}</dd>
              </div>
            </>
          )}
        </dl>
      </div>
    </article>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-slate-600">
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}
