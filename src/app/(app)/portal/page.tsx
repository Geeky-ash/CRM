import { CheckCircle2, CircleDot, MessageSquare } from 'lucide-react';
import Link from 'next/link';
import { ActionButton, QuickForm } from '@/components/forms';
import { PageHeader } from '@/components/PageHeader';
import { Badge, EmptyState, Section, Stat, StatusBadge, Table, Tabs, td, tdNum } from '@/components/ui';
import { requireModule } from '@/lib/auth';
import { moduleMetadata } from '@/lib/module-page';
import { formatters } from '@/lib/page';
import { requirePortalClient } from '@/lib/portal';

export const generateMetadata = () => moduleMetadata('/portal');

const TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'invoices', label: 'Invoices' },
  { key: 'requirements', label: 'Requirements' },
] as const;

export default async function PortalPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const auth = await requireModule('/portal');
  const client = await requirePortalClient(auth);
  const { db, org } = auth;
  const f = formatters(org);
  const t = org.terms;
  const sp = await searchParams;
  const tab = TABS.some((x) => x.key === sp.tab) ? sp.tab! : 'overview';

  const [projects, invoices, forms] = await Promise.all([
    db.project.findMany({
      where: { clientId: client.id },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      include: { milestones: { orderBy: { sortOrder: 'asc' } }, manager: { select: { name: true, email: true } }, _count: { select: { tasks: true } } },
    }),
    db.invoice.findMany({ where: { clientId: client.id, status: { not: 'DRAFT' } }, orderBy: { issueDate: 'desc' }, include: { project: { select: { title: true } } } }),
    db.requirementForm.findMany({ where: { clientId: client.id }, orderBy: { createdAt: 'desc' }, include: { project: { select: { title: true } } } }),
  ]);
  const doneTasks = await db.task.groupBy({ by: ['projectId'], where: { project: { clientId: client.id }, status: 'COMPLETED' }, _count: { _all: true } });
  const open = invoices.filter((i) => !['PAID', 'CANCELLED'].includes(i.status));
  const due = open.reduce((s, i) => s + Number(i.total) - Number(i.amountPaid), 0);
  const toReview = projects.flatMap((p) => p.milestones.filter((m) => m.status === 'DELIVERED').map((m) => ({ ...m, project: p })));
  const formsToReview = forms.filter((x) => x.status === 'PENDING');

  return (
    <>
      <PageHeader
        title={`Welcome, ${client.contactName?.split(' ')[0] ?? client.companyName}`}
        description={`Your ${t.project.many.toLowerCase()}, invoices and requests with ${org.name}.`}
        actions={
          <Link className="btn-secondary" href="/chat">
            <MessageSquare className="h-4 w-4" aria-hidden /> Message the team
          </Link>
        }
      />
      <Tabs active={tab} tabs={TABS.map((x) => ({ key: x.key, label: x.key === 'requirements' && formsToReview.length ? `${x.label} (${formsToReview.length})` : x.label, href: `/portal?tab=${x.key}` }))} />

      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label={`Active ${t.project.many.toLowerCase()}`} value={projects.filter((p) => p.status === 'ACTIVE').length} />
            <Stat label="Waiting for your review" value={toReview.length + formsToReview.length} />
            <Stat label="Balance due" value={f.money(due)} hint={open.length ? `${open.length} open invoice${open.length === 1 ? '' : 's'}` : 'All settled'} />
          </div>

          {toReview.length > 0 && (
            <Section title="Ready for your approval">
              <ul className="divide-y divide-slate-100">
                {toReview.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-start justify-between gap-4 py-4">
                    <div>
                      <p className="font-medium">{m.title}</p>
                      <p className="text-sm text-slate-500">{m.project.title}</p>
                    </div>
                    <div className="flex flex-wrap items-start gap-2">
                      <ActionButton url={`/api/portal/milestones/${m.id}`} method="PATCH" body={{ action: 'approve' }} label="Approve" variant="primary" confirm={`Approve "${m.title}"?`} />
                      <QuickForm
                        toggleLabel="Ask for changes"
                        action={`/api/portal/milestones/${m.id}`}
                        method="PATCH"
                        extra={{ action: 'changes' }}
                        submitLabel="Send"
                        columns={1}
                        fields={[{ name: 'note', label: 'What should change?', type: 'textarea', required: true }]}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {projects.length === 0 ? (
            <EmptyState title={`No ${t.project.many.toLowerCase()} yet.`}>They appear here as soon as work starts.</EmptyState>
          ) : (
            projects.map((p) => {
              const total = p._count.tasks;
              const done = doneTasks.find((d) => d.projectId === p.id)?._count._all ?? 0;
              const pct = total ? Math.round((done / total) * 100) : 0;
              return (
                <Section key={p.id} title={p.title} actions={<StatusBadge status={p.status} />}>
                  <div className="grid gap-6 lg:grid-cols-[1fr_16rem]">
                    <div>
                      {p.scopeSummary && <p className="mb-4 text-sm whitespace-pre-line text-slate-600">{p.scopeSummary}</p>}
                      <div className="mb-1 flex justify-between text-sm">
                        <span className="text-slate-600">Work done</span>
                        <span className="font-medium tabular-nums">{total ? `${pct}%` : 'Planning'}</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${p.title} progress`}>
                        <div className="h-full rounded-full bg-brand-500 transition-[width] duration-500" style={{ width: `${pct}%` }} />
                      </div>
                      {p.milestones.length > 0 && (
                        <ol className="mt-6 space-y-3">
                          {p.milestones.map((m) => {
                            const finished = ['APPROVED', 'INVOICED', 'PAID'].includes(m.status);
                            return (
                              <li key={m.id} className="flex items-start gap-3 text-sm">
                                {finished ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden /> : <CircleDot className={`mt-0.5 h-4 w-4 shrink-0 ${m.status === 'PENDING' ? 'text-slate-300' : 'text-brand-600'}`} aria-hidden />}
                                <div className="flex flex-1 flex-wrap items-baseline justify-between gap-2">
                                  <span className={finished ? 'text-slate-500' : 'font-medium'}>{m.title}</span>
                                  <span className="flex items-center gap-2 text-xs text-slate-500">
                                    {m.dueDate && f.day(m.dueDate)}
                                    {Number(m.amount) > 0 && <span className="tabular-nums">{f.money(m.amount)}</span>}
                                    <StatusBadge status={m.status} />
                                  </span>
                                </div>
                              </li>
                            );
                          })}
                        </ol>
                      )}
                    </div>
                    <dl className="space-y-3 rounded-lg bg-slate-50 p-4 text-sm">
                      {p.startDate && (
                        <div>
                          <dt className="text-slate-500">Started</dt>
                          <dd className="font-medium">{f.day(p.startDate)}</dd>
                        </div>
                      )}
                      {p.targetDate && (
                        <div>
                          <dt className="text-slate-500">Target date</dt>
                          <dd className="font-medium">{f.day(p.targetDate)}</dd>
                        </div>
                      )}
                      {p.manager && (
                        <div>
                          <dt className="text-slate-500">Your contact</dt>
                          <dd className="font-medium">{p.manager.name}</dd>
                          <dd className="text-slate-500">{p.manager.email}</dd>
                        </div>
                      )}
                    </dl>
                  </div>
                </Section>
              );
            })
          )}
        </div>
      )}

      {tab === 'invoices' &&
        (invoices.length === 0 ? (
          <EmptyState title="No invoices yet." />
        ) : (
          <Section title="Invoices">
            <Table head={['Invoice', t.project.one, 'Issued', 'Due', { label: 'Total', right: true }, { label: 'Balance', right: true }, 'Status']}>
              {invoices.map((i) => (
                <tr key={i.id}>
                  <td className={td}>
                    <Link className="font-medium text-brand-700 hover:underline" href={`/portal/invoices/${i.id}`}>
                      {i.number}
                    </Link>
                  </td>
                  <td className={`${td} text-slate-600`}>{i.project?.title ?? '—'}</td>
                  <td className={td}>{f.day(i.issueDate)}</td>
                  <td className={td}>{f.day(i.dueDate)}</td>
                  <td className={tdNum}>{f.money(i.total)}</td>
                  <td className={tdNum}>{i.status === 'CANCELLED' ? '—' : f.money(Number(i.total) - Number(i.amountPaid))}</td>
                  <td className={td}>
                    <StatusBadge status={i.status} />
                  </td>
                </tr>
              ))}
            </Table>
          </Section>
        ))}

      {tab === 'requirements' && (
        <div className="space-y-6">
          <QuickForm
            toggleLabel="Send new requirements"
            action={`/api/clients/${client.id}/requirements`}
            submitLabel="Send for review"
            columns={2}
            fields={[
              { name: 'projectId', label: t.project.one, type: 'select', options: projects.map((p) => ({ value: p.id, label: p.title })), hint: 'Leave empty for something new.' },
              { name: 'targetDate', label: 'Needed by', type: 'date' },
              { name: 'scopeSummary', label: 'What do you need?', type: 'textarea', required: true, wide: true },
              { name: 'deliverables', label: 'What should be delivered?', type: 'textarea', wide: true },
              { name: 'budget', label: 'Budget', type: 'money' },
              { name: 'techStack', label: 'Preferred tools or platforms', placeholder: 'Comma separated' },
            ]}
          />
          {forms.length === 0 ? (
            <EmptyState title="No requirement forms yet." />
          ) : (
            forms.map((r) => (
              <Section
                key={r.id}
                title={`${r.project?.title ?? 'New request'} · revision ${r.revision}`}
                actions={
                  <span className="flex items-center gap-2">
                    <span className="text-xs text-slate-500">{f.day(r.createdAt)}</span>
                    <StatusBadge status={r.status} />
                  </span>
                }
              >
                <p className="text-sm whitespace-pre-line">{r.scopeSummary}</p>
                {r.deliverables && (
                  <>
                    <h4 className="mt-4 text-xs font-semibold tracking-wide text-slate-500 uppercase">Deliverables</h4>
                    <p className="mt-1 text-sm whitespace-pre-line">{r.deliverables}</p>
                  </>
                )}
                <div className="mt-4 flex flex-wrap gap-2 text-sm">
                  {r.budget && <Badge>Budget {f.money(r.budget)}</Badge>}
                  {r.targetDate && <Badge>By {f.day(r.targetDate)}</Badge>}
                  {r.techStack.map((x) => (
                    <Badge key={x}>{x}</Badge>
                  ))}
                </div>
                {r.status === 'PENDING' && (
                  <div className="mt-4 flex gap-2">
                    <ActionButton url={`/api/requirements/${r.id}`} method="PATCH" body={{ status: 'APPROVED' }} label="Approve" variant="primary" />
                    <ActionButton url={`/api/requirements/${r.id}`} method="PATCH" body={{ status: 'REJECTED' }} label="Reject" variant="danger" confirm="Reject these requirements?" />
                  </div>
                )}
              </Section>
            ))
          )}
        </div>
      )}
    </>
  );
}
