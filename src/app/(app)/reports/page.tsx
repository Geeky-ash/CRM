import { Download } from 'lucide-react';
import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, Section, Table, td, tdNum } from '@/components/ui';
import { requireModule } from '@/lib/auth';
import { localDateString } from '@/lib/dates';
import { moduleMetadata } from '@/lib/module-page';
import { can, formatters } from '@/lib/page';
import { reportsFor, totalsRow, type Cell } from '@/lib/reports';

export const generateMetadata = () => moduleMetadata('/reports');

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const PAGE = 50;

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ report?: string; from?: string; to?: string; entity?: string; page?: string }> }) {
  const auth = await requireModule('/reports');
  const { db, org } = auth;
  const f = formatters(org);
  const sp = await searchParams;
  const reports = reportsFor(auth);
  const audit = can(auth, 'audit.view');
  const today = localDateString(new Date(), org.timezone);
  const from = ISO.test(sp.from ?? '') ? sp.from! : `${today.slice(0, 7)}-01`;
  const to = ISO.test(sp.to ?? '') ? sp.to! : today;
  const key = sp.report === 'audit' && audit ? 'audit' : (reports.find((r) => r.key === sp.report)?.key ?? reports[0]?.key ?? (audit ? 'audit' : undefined));
  const groups = [...new Set(reports.map((r) => r.group))];
  const link = (k: string) => `/reports?report=${k}&from=${from}&to=${to}`;
  const qs = `from=${from}&to=${to}`;

  return (
    <>
      <PageHeader title="Reports" description="Numbers per department, for any period, with CSV export." />
      <div className="grid gap-6 lg:grid-cols-[14rem_1fr]">
        <nav aria-label="Reports" className="space-y-5 text-sm">
          {groups.map((g) => (
            <div key={g}>
              <p className="mb-1.5 text-xs font-medium tracking-wide text-slate-500 uppercase">{g}</p>
              <ul className="space-y-0.5">
                {reports
                  .filter((r) => r.group === g)
                  .map((r) => (
                    <li key={r.key}>
                      <Link href={link(r.key)} aria-current={r.key === key ? 'page' : undefined} className={`block rounded-md px-2.5 py-1.5 ${r.key === key ? 'bg-brand-50 font-medium text-brand-700' : 'text-slate-700 hover:bg-slate-100'}`}>
                        {r.label}
                      </Link>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
          {audit && (
            <div>
              <p className="mb-1.5 text-xs font-medium tracking-wide text-slate-500 uppercase">Security</p>
              <Link href={`/reports?report=audit`} aria-current={key === 'audit' ? 'page' : undefined} className={`block rounded-md px-2.5 py-1.5 ${key === 'audit' ? 'bg-brand-50 font-medium text-brand-700' : 'text-slate-700 hover:bg-slate-100'}`}>
                Audit log
              </Link>
            </div>
          )}
        </nav>
        <div className="min-w-0">{key === 'audit' ? <Audit /> : key ? <Report k={key} /> : <EmptyState title="No reports for your modules yet." />}</div>
      </div>
    </>
  );

  async function Report({ k }: { k: string }) {
    const def = reports.find((r) => r.key === k)!;
    const result = await def.run(auth, { from, to });
    const total = totalsRow(result);
    const show = (v: Cell, i: number) => (v === null ? '—' : result.money?.includes(i) ? f.money(Number(v)) : typeof v === 'number' ? v.toLocaleString('en-IN') : v);
    const numeric = result.head.map((_, i) => result.rows.some((r) => typeof r[i] === 'number'));
    return (
      <Section
        title={def.label}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <form className="flex flex-wrap items-center gap-2 text-sm">
              <input type="hidden" name="report" value={k} />
              <label className="sr-only" htmlFor="from">
                From
              </label>
              <input id="from" type="date" name="from" defaultValue={from} className="input w-auto py-1" />
              <span className="text-slate-400">to</span>
              <label className="sr-only" htmlFor="to">
                To
              </label>
              <input id="to" type="date" name="to" defaultValue={to} className="input w-auto py-1" />
              <button className="btn-secondary px-3 py-1">Apply</button>
            </form>
            <a className="btn-secondary px-3 py-1" href={`/api/reports/export?report=${k}&${qs}`}>
              <Download className="h-4 w-4" aria-hidden /> CSV
            </a>
          </div>
        }
      >
        {result.note && <p className="mb-4 text-sm text-slate-500">{result.note}</p>}
        {result.rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">Nothing in this period.</p>
        ) : (
          <Table head={result.head.map((h, i) => (numeric[i] ? { label: h, right: true } : h))}>
            {result.rows.map((r, ri) => (
              <tr key={ri}>
                {r.map((v, i) => (
                  <td key={i} className={numeric[i] ? tdNum : i === 0 ? `${td} font-medium` : td}>
                    {show(v, i)}
                  </td>
                ))}
              </tr>
            ))}
            {total && (
              <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold">
                {total.map((v, i) => (
                  <td key={i} className={numeric[i] ? tdNum : td}>
                    {v === null ? '' : show(v, i)}
                  </td>
                ))}
              </tr>
            )}
          </Table>
        )}
      </Section>
    );
  }

  async function Audit() {
    const page = Math.max(1, Number(sp.page) || 1);
    const where = sp.entity ? { entity: sp.entity } : {};
    const [logs, count, entities] = await Promise.all([
      db.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * PAGE, take: PAGE, include: { actor: { select: { name: true } } } }),
      db.auditLog.count({ where }),
      db.auditLog.groupBy({ by: ['entity'], _count: true, orderBy: { entity: 'asc' } }),
    ]);
    const pages = Math.max(1, Math.ceil(count / PAGE));
    const href = (p: number, e = sp.entity) => `/reports?report=audit${e ? `&entity=${encodeURIComponent(e)}` : ''}${p > 1 ? `&page=${p}` : ''}`;
    return (
      <Section
        title="Audit log"
        actions={
          <a className="btn-secondary px-3 py-1" href="/api/reports/export?report=audit">
            <Download className="h-4 w-4" aria-hidden /> CSV
          </a>
        }
      >
        <div className="mb-4 flex flex-wrap gap-2 text-xs">
          <Link href={href(1, '')} className={chip(!sp.entity)}>
            Everything
          </Link>
          {entities.map((e) => (
            <Link key={e.entity} href={href(1, e.entity)} className={chip(sp.entity === e.entity)}>
              {e.entity} <span className="text-slate-400">{e._count}</span>
            </Link>
          ))}
        </div>
        {logs.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">No entries.</p>
        ) : (
          <Table head={['When', 'Who', 'Action', 'What']}>
            {logs.map((l) => (
              <tr key={l.id}>
                <td className={`${td} whitespace-nowrap text-slate-600`}>{f.dateTime(l.createdAt)}</td>
                <td className={td}>{l.actor?.name ?? 'System'}</td>
                <td className={`${td} text-xs font-medium tracking-wide text-slate-500 uppercase`}>{l.action}</td>
                <td className={td}>
                  {l.summary}
                  <span className="block text-xs text-slate-400">
                    {l.entity}
                    {l.ip && ` · ${l.ip}`}
                  </span>
                </td>
              </tr>
            ))}
          </Table>
        )}
        {pages > 1 && (
          <div className="mt-4 flex items-center justify-between text-sm">
            <span className="text-slate-500">
              Page {page} of {pages}
            </span>
            <span className="flex gap-2">
              {page > 1 && (
                <Link className="btn-secondary px-3 py-1" href={href(page - 1)}>
                  Newer
                </Link>
              )}
              {page < pages && (
                <Link className="btn-secondary px-3 py-1" href={href(page + 1)}>
                  Older
                </Link>
              )}
            </span>
          </div>
        )}
      </Section>
    );
  }
}

const chip = (active: boolean) => `rounded-full border px-3 py-1 font-medium ${active ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 bg-white text-slate-600'}`;
