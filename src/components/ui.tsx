import Link from 'next/link';

const TONES = {
  slate: 'bg-slate-100 text-slate-700',
  blue: 'bg-brand-50 text-brand-700',
  green: 'bg-emerald-50 text-emerald-700',
  amber: 'bg-amber-50 text-amber-800',
  red: 'bg-rose-50 text-rose-700',
  violet: 'bg-indigo-50 text-indigo-700',
} as const;
export type Tone = keyof typeof TONES;

export function Badge({ tone = 'slate', children }: { tone?: Tone; children: React.ReactNode }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${TONES[tone]}`}>{children}</span>;
}

/** Tone for the status enums used across modules. */
export function statusTone(status: string): Tone {
  if (['PAID', 'COMPLETED', 'APPROVED', 'ACCEPTED', 'ON_TRACK', 'ON_TIME', 'DELIVERED', 'CONVERTED', 'DONE', 'ACTIVE', 'WON', 'READ'].includes(status)) return 'green';
  if (['OVERDUE', 'REJECTED', 'DECLINED', 'BLOCKED', 'DELAYED', 'CANCELLED', 'ABSENT', 'LOST', 'URGENT', 'EXPIRED', 'FAILED'].includes(status)) return 'red';
  if (['PARTIALLY_PAID', 'PENDING', 'AT_RISK', 'LATE', 'HALF_DAY', 'REVIEW', 'MISSING_CHECKOUT', 'HIGH', 'ON_HOLD'].includes(status)) return 'amber';
  if (['SENT', 'IN_PROGRESS', 'INVOICED', 'PLANNING'].includes(status)) return 'blue';
  return 'slate';
}

export const humanize = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, ' ');

export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={statusTone(status)}>{humanize(status)}</Badge>;
}

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="card px-6 py-12 text-center">
      <p className="font-medium text-slate-800">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-md text-sm text-slate-500">{children}</div>}
    </div>
  );
}

export function Section({ title, actions, children, className = '' }: { title: string; actions?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`card p-5 ${className}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: string; tone?: 'red' | 'green' }) {
  return (
    <div className="card p-4">
      <p className="text-sm text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums ${tone === 'red' ? 'text-rose-700' : tone === 'green' ? 'text-emerald-700' : ''}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function Tabs({ tabs, active }: { tabs: { key: string; label: string; href: string }[]; active: string }) {
  return (
    <nav className="mb-6 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200 [scrollbar-width:none]" aria-label="Sections">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === active ? 'page' : undefined}
          className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap ${
            t.key === active ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

/** A plain responsive table: horizontal scroll inside its card on narrow screens. */
export function Table({ head, children, empty }: { head: (string | { label: string; right?: boolean })[]; children: React.ReactNode; empty?: React.ReactNode }) {
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide whitespace-nowrap text-slate-500">
          <tr>
            {head.map((h) => {
              const label = typeof h === 'string' ? h : h.label;
              return (
                <th key={label} className={`px-4 py-3 ${typeof h !== 'string' && h.right ? 'text-right' : ''}`}>
                  {label}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
      {empty}
    </div>
  );
}

export const td = 'px-4 py-3';
export const tdNum = 'px-4 py-3 text-right tabular-nums whitespace-nowrap';

export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="mb-3 inline-block text-sm text-slate-500 hover:text-slate-800">
      ← {label}
    </Link>
  );
}

export function DefinitionList({ items }: { items: { label: string; value: React.ReactNode }[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      {items.map((i) => (
        <div key={i.label}>
          <dt className="text-slate-500">{i.label}</dt>
          <dd className="mt-0.5 font-medium text-slate-800">{i.value || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}
