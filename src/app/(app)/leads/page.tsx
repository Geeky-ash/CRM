import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { requireModule } from '@/lib/auth';
import { loadFieldDefs } from '@/lib/custom-fields';
import { moduleMetadata } from '@/lib/module-page';
import { formatDate } from '@/lib/dates';
import { formatMoney } from '@/lib/format';
import { leadScopeFor } from '@/lib/leads/access';
import { defaultPipeline } from '@/lib/leads/pipeline';
import { SOURCE_LABELS } from '@/lib/leads/schemas';
import { hasPermission } from '@/lib/permissions';
import { NewLeadForm } from './NewLeadForm';

export const generateMetadata = () => moduleMetadata('/leads');

const PAGE_SIZE = 25;

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ stage?: string; page?: string }> }) {
  const auth = await requireModule('/leads');
  const { db, org } = auth;
  const terms = org.terms;
  const params = await searchParams;
  const pipeline = await defaultPipeline(db, org.id);
  const stage = pipeline.stages.find((s) => s.id === params.stage);
  const page = Math.max(1, Number(params.page) || 1);
  const money = (v: { toString(): string } | string | number) => formatMoney(v, org.currency, org.country);

  const scope = { ...leadScopeFor(auth), pipelineId: pipeline.id };
  const where = { ...scope, ...(stage ? { stageId: stage.id } : {}) };
  const canAssign = hasPermission(auth.role, 'leads.assign');
  const [leads, total, counts, fields, members] = await Promise.all([
    db.lead.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { assignedTo: { select: { name: true } }, stage: { select: { name: true, kind: true } } },
    }),
    db.lead.count({ where }),
    db.lead.groupBy({ by: ['stageId'], where: scope, _count: { _all: true } }),
    loadFieldDefs(db, 'LEAD'),
    canAssign
      ? db.membership.findMany({
          where: { status: 'ACTIVE', role: { not: 'CLIENT' } },
          select: { userId: true, user: { select: { name: true } } },
          orderBy: { user: { name: 'asc' } },
        })
      : [],
  ]);
  const countFor = (id: string) => counts.find((c) => c.stageId === id)?._count._all ?? 0;
  const columns = fields.filter((f) => f.showInList);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pageHref = (p: number) => `/leads?${new URLSearchParams({ ...(stage ? { stage: stage.id } : {}), page: String(p) })}`;

  const show = (type: string, value: unknown): string => {
    if (value === undefined || value === null || value === '') return '';
    if (Array.isArray(value)) return value.join(', ');
    if (type === 'CHECKBOX') return value ? 'Yes' : 'No';
    if (type === 'MONEY') return money(String(value));
    if (type === 'DATE') return formatDate(String(value), 'UTC');
    return String(value);
  };

  return (
    <>
      <PageHeader
        title={terms.lead.many}
        description={
          hasPermission(auth.role, 'leads.view.all') ? `All ${terms.lead.many.toLowerCase()}` : `${terms.lead.many} assigned to you`
        }
      />

      {hasPermission(auth.role, 'leads.create') && (
        <NewLeadForm
          term={terms.lead.one}
          currency={org.currency}
          stages={pipeline.stages.filter((s) => s.kind === 'OPEN').map((s) => ({ id: s.id, name: s.name }))}
          sources={Object.entries(SOURCE_LABELS).map(([value, label]) => ({ value, label }))}
          members={members.map((m) => ({ id: m.userId, name: m.user.name }))}
          fields={fields.map((f) => ({ key: f.key, label: f.label, type: f.type, options: f.options, required: f.required }))}
        />
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        <StageChip href="/leads" label="All" active={!stage} />
        {pipeline.stages.map((s) => (
          <StageChip key={s.id} href={`/leads?stage=${s.id}`} label={`${s.name} (${countFor(s.id)})`} active={stage?.id === s.id} />
        ))}
      </div>

      {leads.length === 0 ? (
        <div className="card px-6 py-12 text-center">
          <p className="font-medium text-slate-800">
            {stage ? `Nothing in “${stage.name}” right now.` : `No ${terms.lead.many.toLowerCase()} yet.`}
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            {stage
              ? 'Pick another stage above, or move a record here from its row.'
              : `Add your first ${terms.lead.one.toLowerCase()} with the button above. Each one moves through your pipeline stages, which you can change in Settings.`}
          </p>
        </div>
      ) : (
        <>
          {/* Phones: one card per record instead of a sideways-scrolling table. */}
          <ul className="space-y-2 md:hidden">
            {leads.map((lead) => (
              <li key={lead.id} className="card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{lead.name}</div>
                    <div className="text-sm text-slate-500">{lead.phone ?? lead.email}</div>
                  </div>
                  <div className="text-right text-sm font-medium tabular-nums">{money(lead.dealValue)}</div>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                  <span className={lead.stage.kind === 'WON' ? 'font-medium text-emerald-700' : 'font-medium text-slate-700'}>
                    {lead.stage.name}
                  </span>
                  {columns.map((c) => {
                    const v = show(c.type, ((lead.customFields ?? {}) as Record<string, unknown>)[c.key]);
                    return v ? <span key={c.key}>{v}</span> : null;
                  })}
                  <span>{lead.assignedTo?.name ?? 'Unassigned'}</span>
                </div>
              </li>
            ))}
          </ul>

          <div className="card hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead className="whitespace-nowrap border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Stage</th>
                  {columns.map((c) => (
                    <th key={c.key} className="px-4 py-3">
                      {c.label}
                    </th>
                  ))}
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3 text-right">Value</th>
                  <th className="px-4 py-3">Owner</th>
                  <th className="px-4 py-3">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leads.map((lead) => {
                  const custom = (lead.customFields ?? {}) as Record<string, unknown>;
                  return (
                    <tr key={lead.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-medium">{lead.name}</div>
                        {lead.company && <div className="text-xs text-slate-500">{lead.company}</div>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                        <div>{lead.phone}</div>
                        <div className="text-xs">{lead.email}</div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={
                            lead.stage.kind === 'WON' ? 'text-emerald-700' : lead.stage.kind === 'LOST' ? 'text-slate-400' : undefined
                          }
                        >
                          {lead.stage.name}
                        </span>
                      </td>
                      {columns.map((c) => (
                        <td key={c.key} className="px-4 py-3 text-slate-600">
                          {show(c.type, custom[c.key])}
                        </td>
                      ))}
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">{SOURCE_LABELS[lead.source]}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">{money(lead.dealValue)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">{lead.assignedTo?.name ?? 'Unassigned'}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">{formatDate(lead.createdAt, org.timezone)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {pages > 1 && (
        <div className="mt-4 flex items-center justify-end gap-2 text-sm">
          {page > 1 && (
            <Link className="btn-secondary" href={pageHref(page - 1)}>
              Previous
            </Link>
          )}
          <span className="text-slate-500">
            Page {page} of {pages}
          </span>
          {page < pages && (
            <Link className="btn-secondary" href={pageHref(page + 1)}>
              Next
            </Link>
          )}
        </div>
      )}
    </>
  );
}

function StageChip({ href, label, active }: { href: string; label: string; active: boolean }) {
  return (
    <Link
      href={href}
      className={`rounded-full border px-3 py-1 text-xs font-medium ${
        active ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
      }`}
    >
      {label}
    </Link>
  );
}
