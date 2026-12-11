import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionButton, PatchSelect, QuickForm } from '@/components/forms';
import { PageHeader } from '@/components/PageHeader';
import { BackLink, Badge, DefinitionList, Section, StatusBadge } from '@/components/ui';
import { requireModule } from '@/lib/auth';
import { loadFieldDefs } from '@/lib/custom-fields';
import { leadScopeFor } from '@/lib/leads/access';
import { SOURCE_LABELS } from '@/lib/leads/schemas';
import { isModuleEnabled } from '@/lib/modules';
import { can, enumOptions, formatters, staffOptions } from '@/lib/page';
import { leadScore, scoreTone } from '@/lib/leads/score';

export const metadata = { title: 'Details' };

export default async function LeadDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const auth = await requireModule('/leads');
  const { db, org } = auth;
  const { id } = await params;
  const t = org.terms;
  const f = formatters(org);

  const lead = await db.lead.findFirst({
    where: { id, ...leadScopeFor(auth) },
    include: {
      stage: true,
      pipeline: { include: { stages: { orderBy: { sortOrder: 'asc' } } } },
      assignedTo: { select: { name: true } },
      client: { select: { id: true, companyName: true } },
      project: { select: { id: true, title: true } },
      activities: { orderBy: { createdAt: 'desc' }, take: 100, include: { author: { select: { name: true } } } },
      followUps: { orderBy: { dueAt: 'asc' }, include: { assignedTo: { select: { name: true } } } },
      quotations: { orderBy: { createdAt: 'desc' }, select: { id: true, number: true, total: true, status: true } },
      waMessages: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true } },
    },
  });
  if (!lead) notFound();

  const canEdit = can(auth, 'leads.edit');
  const canAssign = can(auth, 'leads.assign');
  const fields = await loadFieldDefs(db, 'LEAD');
  const staff = canAssign ? await staffOptions(db) : [];
  const custom = (lead.customFields ?? {}) as Record<string, unknown>;
  const url = `/api/leads/${lead.id}`;
  const pending = lead.followUps.filter((x) => x.status === 'PENDING');
  const score = leadScore(lead);

  return (
    <>
      <BackLink href="/leads" label={t.lead.many} />
      <PageHeader
        title={lead.name}
        description={[lead.company, SOURCE_LABELS[lead.source], `added ${f.date(lead.createdAt)}`].filter(Boolean).join(' · ')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {score && (
              <span className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-semibold tabular-nums ring-1 ring-inset ${scoreTone(score.score)}`} title={score.reasons.join('\n')}>
                <span className="text-xs font-medium opacity-70">Score</span> {score.score}
              </span>
            )}
            {lead.client ? (
              <Link className="btn-secondary" href={`/clients/${lead.client.id}`}>
                Open {t.client.one.toLowerCase()}
              </Link>
            ) : (
              can(auth, 'leads.convert') &&
              isModuleEnabled(org, 'clients') && (
                <ActionButton
                  url={`${url}/convert`}
                  body={{ createProject: true }}
                  variant="primary"
                  label={`Convert to ${t.client.one.toLowerCase()}`}
                  confirm={`Create a ${t.client.one.toLowerCase()}${isModuleEnabled(org, 'projects') ? ` and a ${t.project.one.toLowerCase()}` : ''} from this ${t.lead.one.toLowerCase()}?`}
                  redirectTo="/clients/:id"
                />
              )
            )}
            {can(auth, 'finance.manage') && isModuleEnabled(org, 'finance') && (
              <Link className="btn-secondary" href={`/finance/quotations/new?leadId=${lead.id}`}>
                New quotation
              </Link>
            )}
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Section title="Pipeline">
            <div className="flex flex-wrap gap-2" role="list">
              {lead.pipeline.stages.map((s) => (
                <span
                  key={s.id}
                  role="listitem"
                  aria-current={s.id === lead.stageId ? 'step' : undefined}
                  className={`rounded-full px-3 py-1 text-xs font-medium ${
                    s.id === lead.stageId ? 'bg-brand-600 text-white' : s.sortOrder < lead.stage.sortOrder ? 'bg-brand-50 text-brand-700' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {s.name}
                </span>
              ))}
            </div>
            {canEdit && (
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                <label className="block text-sm">
                  <span className="font-medium text-slate-700">Move to stage</span>
                  <PatchSelect url={url} field="stageId" value={lead.stageId} label="Stage" options={lead.pipeline.stages.map((s) => ({ value: s.id, label: s.name }))} />
                </label>
                <label className="block text-sm">
                  <span className="font-medium text-slate-700">Quality</span>
                  <PatchSelect url={url} field="quality" value={lead.quality} label="Quality" options={enumOptions(['UNRATED', 'HOT', 'WARM', 'COLD', 'JUNK'])} />
                </label>
                {canAssign && (
                  <label className="block text-sm">
                    <span className="font-medium text-slate-700">Owner</span>
                    <PatchSelect url={url} field="assignedToId" value={lead.assignedToId ?? ''} label="Owner" allowEmpty options={staff} />
                  </label>
                )}
              </div>
            )}
            {lead.stage.kind === 'LOST' && lead.lostReason && <p className="mt-3 text-sm text-slate-600">Lost: {lead.lostReason}</p>}
          </Section>

          {canEdit && (
            <Section title="Log a note or call">
              <QuickForm action={url} method="PATCH" reset columns={1} submitLabel="Add to timeline" savedText="Added." fields={[{ name: 'note', label: 'Note', type: 'textarea', required: true, placeholder: 'Called, discussed budget…' }]} />
            </Section>
          )}

          <Section title="Timeline">
            {lead.activities.length === 0 ? (
              <p className="text-sm text-slate-500">Nothing yet.</p>
            ) : (
              <ol className="space-y-3">
                {lead.activities.map((a) => (
                  <li key={a.id} className="flex gap-3 text-sm">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-500" aria-hidden />
                    <div className="min-w-0">
                      <p className="whitespace-pre-wrap text-slate-800">{a.content}</p>
                      <p className="text-xs text-slate-500">
                        {a.author?.name ?? 'System'} · {f.dateTime(a.createdAt)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Section>
        </div>

        <div className="space-y-6">
          <Section title="Details">
            <DefinitionList
              items={[
                {
                  label: 'Phone',
                  value: lead.phone && (
                    <span className="flex flex-wrap gap-x-3">
                      <a className="text-brand-700 hover:underline" href={`tel:${lead.phone.replace(/[^\d+]/g, '')}`}>
                        {lead.phone}
                      </a>
                      <a className="text-xs font-normal text-emerald-700 hover:underline" href={`https://wa.me/${lead.waId ?? (lead.phone.replace(/\D/g, '').length === 10 && org.country === 'IN' ? '91' : '') + lead.phone.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer">
                        WhatsApp
                      </a>
                    </span>
                  ),
                },
                { label: 'Email', value: lead.email && <a className="break-all text-brand-700 hover:underline" href={`mailto:${lead.email}`}>{lead.email}</a> },
                { label: 'Value', value: f.money(lead.dealValue) },
                { label: 'Owner', value: lead.assignedTo?.name ?? 'Unassigned' },
                ...fields.filter((d) => !d.archived).map((d) => ({ label: d.label, value: Array.isArray(custom[d.key]) ? (custom[d.key] as string[]).join(', ') : String(custom[d.key] ?? '') })),
              ]}
            />
            {lead.requirements && <p className="mt-4 text-sm whitespace-pre-wrap text-slate-700">{lead.requirements}</p>}
            {lead.project && (
              <p className="mt-4 text-sm">
                {t.project.one}:{' '}
                <Link className="font-medium text-brand-700 hover:underline" href={`/projects/${lead.project.id}`}>
                  {lead.project.title}
                </Link>
              </p>
            )}
          </Section>

          {canEdit && (
            <Section title="Edit details">
              <QuickForm
                action={url}
                method="PATCH"
                columns={1}
                submitLabel="Save"
                fields={[
                  { name: 'name', label: 'Name', required: true, defaultValue: lead.name },
                  { name: 'company', label: 'Company', defaultValue: lead.company },
                  { name: 'phone', label: 'Phone', type: 'tel', defaultValue: lead.phone },
                  { name: 'email', label: 'Email', type: 'email', defaultValue: lead.email },
                  { name: 'dealValue', label: `Value (${org.currency})`, type: 'money', defaultValue: lead.dealValue.toString() },
                  ...(lead.stage.kind === 'LOST' ? [{ name: 'lostReason', label: 'Reason lost', defaultValue: lead.lostReason }] : []),
                  { name: 'requirements', label: 'Requirements', type: 'textarea' as const, defaultValue: lead.requirements },
                ]}
              />
            </Section>
          )}

          <Section title="Follow-ups">
            {pending.length === 0 && <p className="text-sm text-slate-500">No follow-up planned.</p>}
            <ul className="space-y-2">
              {lead.followUps.map((x) => (
                <li key={x.id} className="flex items-start justify-between gap-2 text-sm">
                  <div>
                    <p className={x.status === 'PENDING' && x.dueAt < new Date() ? 'font-medium text-rose-700' : 'font-medium'}>{f.dateTime(x.dueAt)}</p>
                    {x.notes && <p className="text-slate-600">{x.notes}</p>}
                  </div>
                  {x.status === 'PENDING' && canEdit ? (
                    <span className="flex gap-1">
                      <ActionButton small url={`/api/follow-ups/${x.id}`} method="PATCH" body={{ status: 'DONE' }} label="Done" />
                      <ActionButton small url={`/api/follow-ups/${x.id}`} method="PATCH" body={{ status: 'CANCELLED' }} label="Cancel" variant="danger" />
                    </span>
                  ) : (
                    <StatusBadge status={x.status} />
                  )}
                </li>
              ))}
            </ul>
            {canEdit && (
              <div className="mt-4 border-t border-slate-100 pt-4">
                <QuickForm
                  action={`${url}/follow-ups`}
                  columns={1}
                  submitLabel="Schedule follow-up"
                  fields={[
                    { name: 'dueAt', label: 'When', type: 'datetime-local', required: true },
                    { name: 'notes', label: 'What to do', placeholder: 'Call about the site visit' },
                  ]}
                />
              </div>
            )}
          </Section>

          {lead.quotations.length > 0 && (
            <Section title="Quotations">
              <ul className="space-y-2 text-sm">
                {lead.quotations.map((q) => (
                  <li key={q.id} className="flex items-center justify-between gap-2">
                    <Link className="font-medium text-brand-700 hover:underline" href={`/finance/quotations/${q.id}`}>
                      {q.number}
                    </Link>
                    <span className="flex items-center gap-2">
                      {f.money(q.total)} <StatusBadge status={q.status} />
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {(lead.waId || lead.waMessages.length > 0) && can(auth, 'whatsapp.use') && (
            <Section title="WhatsApp">
              <Link className="text-sm font-medium text-brand-700 hover:underline" href={`/assistant/whatsapp?lead=${lead.id}`}>
                Open conversation
              </Link>{' '}
              {lead.whatsappAiPaused && <Badge tone="amber">AI paused</Badge>}
            </Section>
          )}
        </div>
      </div>
    </>
  );
}
