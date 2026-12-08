import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { requireModule } from '@/lib/auth';
import { db } from '@/lib/db';
import { formatDateIn } from '@/lib/dates';
import { formatInr } from '@/lib/format';
import { leadScopeFor } from '@/lib/leads/access';
import { LEAD_STAGES, STAGE_LABELS } from '@/lib/leads/schemas';
import { hasPermission } from '@/lib/permissions';
import { NewLeadForm } from './NewLeadForm';

export const metadata = { title: 'Leads' };

const PAGE_SIZE = 25;

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ stage?: string; page?: string }> }) {
  const user = await requireModule('/leads');
  const params = await searchParams;
  const stage = LEAD_STAGES.find((s) => s === params.stage);
  const page = Math.max(1, Number(params.page) || 1);

  const where = { ...leadScopeFor(user), ...(stage ? { stage } : {}) };
  const [leads, total, counts] = await Promise.all([
    db.lead.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { assignedTo: { select: { name: true } } },
    }),
    db.lead.count({ where }),
    db.lead.groupBy({ by: ['stage'], where: leadScopeFor(user), _count: true }),
  ]);
  const countFor = (s: string) => counts.find((c) => c.stage === s)?._count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <>
      <PageHeader
        title="Leads"
        description={hasPermission(user.role, 'leads.view.all') ? 'All leads' : 'Leads assigned to you'}
      />

      {hasPermission(user.role, 'leads.create') && <NewLeadForm />}

      <div className="mb-4 flex flex-wrap gap-2">
        <StageChip href="/leads" label="All" active={!stage} />
        {LEAD_STAGES.map((s) => (
          <StageChip key={s} href={`/leads?stage=${s}`} label={`${STAGE_LABELS[s]} (${countFor(s)})`} active={stage === s} />
        ))}
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Contact</th>
              <th className="px-4 py-3">Stage</th>
              <th className="px-4 py-3">Source</th>
              <th className="px-4 py-3 text-right">Deal value</th>
              <th className="px-4 py-3">Owner</th>
              <th className="px-4 py-3">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {leads.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                  No leads yet.
                </td>
              </tr>
            )}
            {leads.map((lead) => (
              <tr key={lead.id} className="hover:bg-slate-50">
                <td className="px-4 py-3">
                  <div className="font-medium">{lead.name}</div>
                  {lead.company && <div className="text-xs text-slate-500">{lead.company}</div>}
                </td>
                <td className="px-4 py-3 text-slate-600">
                  <div>{lead.phone}</div>
                  <div className="text-xs">{lead.email}</div>
                </td>
                <td className="px-4 py-3">{STAGE_LABELS[lead.stage]}</td>
                <td className="px-4 py-3 text-slate-600">{lead.source.replace('_', ' ').toLowerCase()}</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatInr(lead.dealValue)}</td>
                <td className="px-4 py-3 text-slate-600">{lead.assignedTo?.name ?? 'Unassigned'}</td>
                <td className="px-4 py-3 text-slate-600">{formatDateIn(lead.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div className="mt-4 flex items-center justify-end gap-2 text-sm">
          {page > 1 && (
            <Link className="btn-secondary" href={`/leads?${new URLSearchParams({ ...(stage ? { stage } : {}), page: String(page - 1) })}`}>
              Previous
            </Link>
          )}
          <span className="text-slate-500">
            Page {page} of {pages}
          </span>
          {page < pages && (
            <Link className="btn-secondary" href={`/leads?${new URLSearchParams({ ...(stage ? { stage } : {}), page: String(page + 1) })}`}>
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
