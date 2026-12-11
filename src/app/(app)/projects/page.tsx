import Link from 'next/link';
import { QuickForm } from '@/components/forms';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, StatusBadge, Table, td, tdNum } from '@/components/ui';
import { requireModule } from '@/lib/auth';
import { moduleMetadata } from '@/lib/module-page';
import { can, enumOptions, formatters, projectScopeFor, staffOptions } from '@/lib/page';

export const generateMetadata = () => moduleMetadata('/projects');

const STATUSES = ['PLANNING', 'ACTIVE', 'REVIEW', 'ON_HOLD', 'COMPLETED', 'CANCELLED'];

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ status?: string; new?: string; clientId?: string }> }) {
  const auth = await requireModule('/projects');
  const { db, org } = auth;
  const t = org.terms;
  const f = formatters(org);
  const params = await searchParams;
  const status = STATUSES.includes(params.status ?? '') ? params.status : undefined;
  const manage = can(auth, 'projects.manage');

  const [projects, clients, staff] = await Promise.all([
    db.project.findMany({
      where: { ...projectScopeFor(auth), ...(status ? { status: status as never } : { status: { notIn: ['COMPLETED', 'CANCELLED'] } }) },
      orderBy: [{ targetDate: 'asc' }],
      take: 300,
      include: {
        client: { select: { companyName: true } },
        manager: { select: { name: true } },
        tasks: { select: { status: true } },
      },
    }),
    manage ? db.client.findMany({ orderBy: { companyName: 'asc' }, select: { id: true, companyName: true }, take: 1000 }) : [],
    manage ? staffOptions(db) : [],
  ]);

  return (
    <>
      <PageHeader title={t.project.many} description={can(auth, 'projects.view.all') ? `All ${t.project.many.toLowerCase()}` : `${t.project.many} you work on`} />

      {manage && (
        clients.length === 0 ? (
          <p className="mb-4 text-sm text-slate-600">
            Add a {t.client.one.toLowerCase()} first:{' '}
            <Link href="/clients" className="font-medium text-brand-700 hover:underline">
              {t.client.many}
            </Link>
          </p>
        ) : (
          <QuickForm
            toggleLabel={`New ${t.project.one.toLowerCase()}`}
            action="/api/projects"
            submitLabel={`Create ${t.project.one.toLowerCase()}`}
            redirectTo="/projects/:id"
            fields={[
              { name: 'title', label: 'Title', required: true },
              { name: 'clientId', label: t.client.one, type: 'select', required: true, options: clients.map((c) => ({ value: c.id, label: c.companyName })), defaultValue: params.clientId },
              { name: 'managerId', label: 'Manager', type: 'select', options: staff },
              { name: 'budget', label: `Value (${org.currency})`, type: 'money', hint: 'Split into milestones by your Settings rule.' },
              { name: 'startDate', label: 'Start', type: 'date' },
              { name: 'targetDate', label: 'Target date', type: 'date' },
              { name: 'withMilestones', label: 'Create milestones from the value', type: 'checkbox', defaultValue: true },
              { name: 'scopeSummary', label: 'Scope', type: 'textarea', wide: true },
            ]}
          />
        )
      )}

      <div className="mb-4 flex flex-wrap gap-2 text-xs">
        <Link href="/projects" className={`rounded-full border px-3 py-1 font-medium ${!status ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 bg-white text-slate-600'}`}>
          Open
        </Link>
        {enumOptions(STATUSES).map((s) => (
          <Link key={s.value} href={`/projects?status=${s.value}`} className={`rounded-full border px-3 py-1 font-medium ${status === s.value ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 bg-white text-slate-600'}`}>
            {s.label}
          </Link>
        ))}
      </div>

      {projects.length === 0 ? (
        <EmptyState title={`No ${t.project.many.toLowerCase()} here.`}>Convert a won {t.lead.one.toLowerCase()} or create one above.</EmptyState>
      ) : (
        <Table head={['Title', t.client.one, 'Manager', 'Progress', 'Target', 'Health', 'Status', ...(can(auth, 'money.view') ? [{ label: 'Value', right: true }] : [])]}>
          {projects.map((p) => {
            const done = p.tasks.filter((x) => x.status === 'COMPLETED').length;
            const pct = p.tasks.length ? Math.round((done / p.tasks.length) * 100) : 0;
            const late = p.targetDate && p.targetDate < new Date() && p.status !== 'COMPLETED';
            return (
              <tr key={p.id} className="hover:bg-slate-50">
                <td className={td}>
                  <Link href={`/projects/${p.id}`} className="font-medium hover:text-brand-700">
                    {p.title}
                  </Link>
                </td>
                <td className={`${td} text-slate-600`}>{p.client.companyName}</td>
                <td className={`${td} text-slate-600`}>{p.manager?.name ?? '—'}</td>
                <td className={td}>
                  <div className="flex items-center gap-2">
                    <span className="h-1.5 w-20 rounded bg-slate-100">
                      <span className="block h-1.5 rounded bg-brand-500" style={{ width: `${pct}%` }} />
                    </span>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {done}/{p.tasks.length}
                    </span>
                  </div>
                </td>
                <td className={`${td} whitespace-nowrap ${late ? 'font-medium text-rose-700' : 'text-slate-600'}`}>{f.day(p.targetDate)}</td>
                <td className={td}>
                  <StatusBadge status={p.health} />
                </td>
                <td className={td}>
                  <StatusBadge status={p.status} />
                </td>
                {can(auth, 'money.view') && <td className={tdNum}>{f.money(p.budget)}</td>}
              </tr>
            );
          })}
        </Table>
      )}
    </>
  );
}
