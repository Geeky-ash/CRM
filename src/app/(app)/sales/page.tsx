import type { PeriodType } from '@prisma/client';
import Link from 'next/link';
import { ActionButton, QuickForm } from '@/components/forms';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, Section, Stat, StatusBadge, Table, td, tdNum } from '@/components/ui';
import { requireModule } from '@/lib/auth';
import { addDays, localDateString } from '@/lib/dates';
import { moduleMetadata } from '@/lib/module-page';
import { can, formatters, isoDay, staffOptions } from '@/lib/page';
import { achievements, periodLabel, periodRange } from '@/lib/sales';

export const generateMetadata = () => moduleMetadata('/sales');

const PERIODS: { key: PeriodType; label: string }[] = [
  { key: 'MONTHLY', label: 'Month' },
  { key: 'WEEKLY', label: 'Week' },
  { key: 'DAILY', label: 'Day' },
];

export default async function SalesPage({ searchParams }: { searchParams: Promise<{ period?: string; date?: string }> }) {
  const auth = await requireModule('/sales');
  const { db, org, user } = auth;
  const f = formatters(org);
  const sp = await searchParams;
  const manage = can(auth, 'sales.targets.manage');
  const type: PeriodType = PERIODS.some((p) => p.key === sp.period) ? (sp.period as PeriodType) : 'MONTHLY';
  const todayIso = localDateString(new Date(), org.timezone);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? '') ? sp.date! : todayIso;
  const { start, end } = periodRange(type, date);
  const prev = isoDay(addDays(start, -1));
  const next = isoDay(end);

  const [targets, achieved, staff, incentives] = await Promise.all([
    db.salesTarget.findMany({ where: { periodType: type, periodStart: start }, include: { user: { select: { id: true, name: true } } } }),
    achievements(db, org.timezone, start, end),
    staffOptions(db),
    db.incentiveRecord.findMany({ where: manage ? {} : { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 100, include: { user: { select: { name: true } } } }),
  ]);
  const names = new Map(staff.map((s) => [s.value, s.label]));
  const people = [...new Set([...targets.map((t) => t.userId), ...achieved.keys()])];
  const rows = people
    .map((id) => {
      const t = targets.find((x) => x.userId === id);
      const a = achieved.get(id) ?? { amount: 0, deals: 0 };
      const pct = t && Number(t.targetAmount) > 0 ? Math.round((a.amount / Number(t.targetAmount)) * 100) : null;
      return { id, name: t?.user.name ?? names.get(id) ?? 'Former member', t, a, pct };
    })
    .sort((x, y) => y.a.amount - x.a.amount);
  const totalTarget = targets.reduce((s, t) => s + Number(t.targetAmount), 0);
  const totalWon = rows.reduce((s, r) => s + r.a.amount, 0);
  const pendingTotal = incentives.filter((i) => i.status !== 'PAID').reduce((s, i) => s + Number(i.amount), 0);
  const href = (p: PeriodType, d: string) => `/sales?period=${p}&date=${d}`;

  return (
    <>
      <PageHeader title="Sales Targets" description="Targets, what each person has won against them, and incentives." />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-lg border border-slate-200 bg-white p-1 text-sm">
          {PERIODS.map((p) => (
            <Link key={p.key} href={href(p.key, date)} className={`rounded-md px-3 py-1 font-medium ${p.key === type ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:text-slate-900'}`}>
              {p.label}
            </Link>
          ))}
        </div>
        <div className="flex items-center gap-2 text-sm">
          <Link className="btn-secondary px-2 py-1" href={href(type, prev)} aria-label="Previous period">
            ←
          </Link>
          <span className="min-w-40 text-center font-medium">{periodLabel(type, start)}</span>
          <Link className="btn-secondary px-2 py-1" href={href(type, next)} aria-label="Next period">
            →
          </Link>
        </div>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Team target" value={f.money(totalTarget)} />
        <Stat label="Won" value={f.money(totalWon)} hint={totalTarget > 0 ? `${Math.round((totalWon / totalTarget) * 100)}% of target` : undefined} tone={totalTarget > 0 && totalWon >= totalTarget ? 'green' : undefined} />
        <Stat label={manage ? 'Incentives to settle' : 'My incentives to come'} value={f.money(pendingTotal)} />
      </div>

      <Section title="Leaderboard" className="mb-6">
        {rows.length === 0 ? (
          <EmptyState title="No targets or won deals in this period." />
        ) : (
          <Table head={['Person', { label: 'Target', right: true }, { label: 'Won', right: true }, 'Progress', { label: 'Deals', right: true }, { label: 'Incentive', right: true }, '']}>
            {rows.map((r) => (
              <tr key={r.id} className={r.id === user.id ? 'bg-brand-50/40' : undefined}>
                <td className={`${td} font-medium`}>{r.name}</td>
                <td className={tdNum}>{r.t ? f.money(r.t.targetAmount) : '—'}</td>
                <td className={tdNum}>{f.money(r.a.amount)}</td>
                <td className={`${td} w-48`}>
                  {r.pct === null ? (
                    <span className="text-xs text-slate-400">No target</span>
                  ) : (
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={r.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${r.name} progress`}>
                        <div className={`h-full rounded-full ${r.pct >= 100 ? 'bg-emerald-500' : 'bg-brand-500'}`} style={{ width: `${Math.min(r.pct, 100)}%` }} />
                      </div>
                      <span className="w-10 text-right text-xs tabular-nums text-slate-600">{r.pct}%</span>
                    </div>
                  )}
                </td>
                <td className={tdNum}>
                  {r.a.deals}
                  {r.t && r.t.targetDeals > 0 && <span className="text-slate-400">/{r.t.targetDeals}</span>}
                </td>
                <td className={tdNum}>{r.t && Number(r.t.incentiveRate) > 0 ? `${Number(r.t.incentiveRate)}%` : '—'}</td>
                <td className={td}>{manage && r.t && <ActionButton small variant="link" url={`/api/sales/targets/${r.t.id}`} method="DELETE" label="Remove" confirm="Remove this target?" />}</td>
              </tr>
            ))}
          </Table>
        )}
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        {manage && (
          <Section title={`Set a target for ${periodLabel(type, start)}`}>
            <QuickForm
              action="/api/sales/targets"
              submitLabel="Save target"
              extra={{ periodType: type, date: isoDay(start) }}
              fields={[
                { name: 'userId', label: 'Person', type: 'select', required: true, options: staff.filter((s) => ['SALES', 'ADMIN'].includes(s.role)), wide: true },
                { name: 'targetAmount', label: 'Target value', type: 'money', required: true },
                { name: 'targetDeals', label: 'Target deals', type: 'number' },
                { name: 'incentiveRate', label: 'Incentive % of deal value', type: 'number', step: '0.1', hint: 'Leave 0 for no incentive.' },
              ]}
            />
            <p className="mt-3 text-xs text-slate-500">Saving again for the same person and period replaces the target.</p>
          </Section>
        )}
        <Section
          title="Incentives"
          actions={manage && <ActionButton small url="/api/sales/incentives" body={{ periodType: type, date: isoDay(start) }} label="Calculate for this period" />}
          className={manage ? undefined : 'lg:col-span-2'}
        >
          {incentives.length === 0 ? (
            <p className="text-sm text-slate-500">No incentives yet. They are calculated from won deals of people whose target has an incentive rate.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {incentives.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <span className="font-medium">{manage ? i.user.name : i.periodLabel}</span>
                    <span className="block text-xs text-slate-500">
                      {manage && `${i.periodLabel} · `}
                      {Number(i.ratePercent)}% of {f.money(i.dealAmount)}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="font-medium tabular-nums">{f.money(i.amount)}</span>
                    <StatusBadge status={i.status} />
                    {manage && i.status === 'PENDING' && <ActionButton small url={`/api/sales/incentives/${i.id}`} method="PATCH" body={{ status: 'APPROVED' }} label="Approve" />}
                    {manage && i.status === 'APPROVED' && <ActionButton small url={`/api/sales/incentives/${i.id}`} method="PATCH" body={{ status: 'PAID' }} label="Mark paid" confirm="Mark paid? It is booked as an expense in the cashbook." />}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
      <p className="mt-6 text-xs text-slate-500">
        Won is the deal value of {org.terms.lead.many.toLowerCase()} moved to a won stage in the period, credited to their owner.
      </p>
    </>
  );
}
