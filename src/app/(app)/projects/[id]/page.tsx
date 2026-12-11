import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionButton, PatchSelect, PromptButton, QuickForm } from '@/components/forms';
import { PageHeader } from '@/components/PageHeader';
import { BackLink, Badge, DefinitionList, Section, StatusBadge } from '@/components/ui';
import { requireModule } from '@/lib/auth';
import { isModuleEnabled } from '@/lib/modules';
import { can, enumOptions, formatters, isoDay, projectScopeFor, staffOptions } from '@/lib/page';

export const metadata = { title: 'Project' };

const COLUMNS = ['PENDING', 'IN_PROGRESS', 'REVIEW', 'COMPLETED'] as const;
const PRIORITY_TONE = { URGENT: 'red', HIGH: 'amber', MEDIUM: 'slate', LOW: 'slate' } as const;

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const auth = await requireModule('/projects');
  const { db, org, user } = auth;
  const { id } = await params;
  const t = org.terms;
  const f = formatters(org);

  const project = await db.project.findFirst({
    where: { id, ...projectScopeFor(auth) },
    include: {
      client: { select: { id: true, companyName: true } },
      manager: { select: { name: true } },
      milestones: { orderBy: { sortOrder: 'asc' } },
      tasks: { orderBy: [{ status: 'asc' }, { dueDate: 'asc' }], include: { assignedTo: { select: { name: true } } } },
      invoices: { orderBy: { issueDate: 'desc' }, select: { id: true, number: true, total: true, amountPaid: true, status: true, billingType: true } },
      channels: { select: { id: true, kind: true } },
    },
  });
  if (!project) notFound();

  const manage = can(auth, 'projects.manage');
  const money = can(auth, 'money.view');
  const finance = can(auth, 'finance.manage') && isModuleEnabled(org, 'finance');
  const staff = manage ? await staffOptions(db) : [];
  const url = `/api/projects/${project.id}`;
  const done = project.tasks.filter((x) => x.status === 'COMPLETED').length;
  const hours = project.tasks.reduce((a, x) => a + Number(x.loggedHours), 0);
  const estimate = project.tasks.reduce((a, x) => a + Number(x.estimatedHours), 0);
  const billed = project.invoices.filter((i) => i.status !== 'CANCELLED').reduce((a, i) => a + Number(i.total), 0);
  const statusOptions = enumOptions(COLUMNS);

  return (
    <>
      <BackLink href="/projects" label={t.project.many} />
      <PageHeader
        title={project.title}
        description={`${project.client.companyName} · ${f.day(project.startDate)} to ${f.day(project.targetDate)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={project.health} />
            <StatusBadge status={project.status} />
            {isModuleEnabled(org, 'chat') && project.channels.length > 0 && (
              <Link className="btn-secondary" href={`/chat?channel=${project.channels.find((c) => c.kind === 'PROJECT_INTERNAL')?.id ?? project.channels[0].id}`}>
                Team chat
              </Link>
            )}
            {finance && project.status === 'COMPLETED' && !project.finalInvoiceId && (
              <ActionButton url={`/api/projects/${project.id}/final-invoice`} label="Raise final invoice" variant="primary" confirm="Create the final invoice for the unbilled balance?" redirectTo="/finance/invoices/:id" />
            )}
          </div>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <div className="card p-4">
          <p className="text-sm text-slate-500">{t.task.many} done</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {done}/{project.tasks.length}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-sm text-slate-500">Hours logged</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {hours.toFixed(1)}
            <span className="text-sm font-normal text-slate-500"> / {estimate.toFixed(1)} est.</span>
          </p>
        </div>
        {money && (
          <>
            <div className="card p-4">
              <p className="text-sm text-slate-500">Value</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{f.money(project.budget)}</p>
            </div>
            <div className="card p-4">
              <p className="text-sm text-slate-500">Billed</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{f.money(billed)}</p>
            </div>
          </>
        )}
      </div>

      <section aria-label={`${t.task.many} board`} className="mb-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold">{t.task.many}</h2>
        </div>
        {manage && (
          <QuickForm
            toggleLabel={`New ${t.task.one.toLowerCase()}`}
            action={`${url}/tasks`}
            submitLabel={`Add ${t.task.one.toLowerCase()}`}
            columns={3}
            fields={[
              { name: 'title', label: 'Title', required: true },
              { name: 'assignedToId', label: 'Assign to', type: 'select', options: staff },
              { name: 'priority', label: 'Priority', type: 'select', required: true, options: enumOptions(['URGENT', 'HIGH', 'MEDIUM', 'LOW']), defaultValue: 'MEDIUM' },
              { name: 'dueDate', label: 'Due', type: 'date' },
              { name: 'estimatedHours', label: 'Estimate (hours)', type: 'number' },
              { name: 'description', label: 'Description', type: 'textarea', wide: true },
            ]}
          />
        )}
        <div className="-mx-4 flex gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:px-0 xl:grid-cols-4">
          {COLUMNS.map((col) => {
            const tasks = project.tasks.filter((x) => x.status === col);
            return (
              <div key={col} className="w-72 shrink-0 rounded-xl bg-slate-100/70 p-3 sm:w-auto">
                <h3 className="mb-2 px-1 text-sm font-semibold text-slate-700">
                  {statusOptions.find((o) => o.value === col)?.label} <span className="font-normal text-slate-500">{tasks.length}</span>
                </h3>
                <ul className="space-y-2">
                  {tasks.map((task) => {
                    const mine = task.assignedToId === user.id;
                    const late = task.dueDate && task.dueDate < new Date() && task.status !== 'COMPLETED';
                    return (
                      <li key={task.id} className="card p-3 text-sm">
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-medium">{task.title}</p>
                          <Badge tone={PRIORITY_TONE[task.priority]}>{task.priority.toLowerCase()}</Badge>
                        </div>
                        {task.description && <p className="mt-1 line-clamp-3 text-xs text-slate-600">{task.description}</p>}
                        <p className="mt-2 text-xs text-slate-500">
                          {task.assignedTo?.name ?? 'Unassigned'}
                          {task.dueDate && <span className={late ? 'font-medium text-rose-700' : ''}> · due {f.day(task.dueDate)}</span>}
                          {' · '}
                          {Number(task.loggedHours)}h{Number(task.estimatedHours) ? ` / ${Number(task.estimatedHours)}h` : ''}
                        </p>
                        {(manage || mine) && (
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <PatchSelect small url={`/api/tasks/${task.id}`} field="status" value={task.status} label="Status" options={statusOptions} />
                            {manage && <PatchSelect small url={`/api/tasks/${task.id}`} field="assignedToId" value={task.assignedToId ?? ''} label="Assignee" allowEmpty options={staff} />}
                            {mine && <PromptButton url={`/api/tasks/${task.id}`} field="logHours" label="Log hours" prompt="Hours worked (e.g. 1.5)" />}
                            {manage && <ActionButton small variant="link" url={`/api/tasks/${task.id}`} method="DELETE" label="Delete" confirm="Delete this task?" />}
                          </div>
                        )}
                      </li>
                    );
                  })}
                  {tasks.length === 0 && <li className="px-1 py-4 text-center text-xs text-slate-400">Empty</li>}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Section title={org.industry === 'REAL_ESTATE' || org.industry === 'EDUCATION' ? 'Payment plan' : 'Milestones'}>
            {project.milestones.length === 0 && <p className="text-sm text-slate-500">No milestones yet.</p>}
            <ul className="divide-y divide-slate-100">
              {project.milestones.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <div>
                    <p className="font-medium">{m.title}</p>
                    <p className="text-xs text-slate-500">
                      {money && `${f.money(m.amount)} · `}
                      {m.dueDate ? `due ${f.day(m.dueDate)}` : 'no date'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {manage && !['INVOICED', 'PAID'].includes(m.status) ? (
                      <PatchSelect small url={`/api/milestones/${m.id}`} field="status" value={m.status} label="Milestone status" options={enumOptions(['PENDING', 'IN_PROGRESS', 'DELIVERED', 'APPROVED'])} />
                    ) : (
                      <StatusBadge status={m.status} />
                    )}
                    {finance && !['INVOICED', 'PAID'].includes(m.status) && Number(m.amount) > 0 && (
                      <Link className="text-xs font-medium text-brand-700 hover:underline" href={`/finance/invoices/new?milestoneId=${m.id}`}>
                        Bill it
                      </Link>
                    )}
                    {manage && !['INVOICED', 'PAID'].includes(m.status) && (
                      <ActionButton small variant="link" url={`/api/milestones/${m.id}`} method="DELETE" label="Remove" confirm="Remove this milestone?" />
                    )}
                  </div>
                </li>
              ))}
            </ul>
            {manage && (
              <div className="mt-3 border-t border-slate-100 pt-3">
                <QuickForm
                  toggleLabel="Add milestone"
                  action={`${url}/milestones`}
                  submitLabel="Add"
                  columns={3}
                  fields={[
                    { name: 'title', label: 'Title', required: true },
                    { name: 'amount', label: `Amount (${org.currency})`, type: 'money' },
                    { name: 'dueDate', label: 'Due', type: 'date' },
                  ]}
                />
              </div>
            )}
          </Section>

          {can(auth, 'finance.view') && project.invoices.length > 0 && (
            <Section title="Invoices">
              <ul className="space-y-2 text-sm">
                {project.invoices.map((i) => (
                  <li key={i.id} className="flex items-center justify-between">
                    <Link className="font-medium text-brand-700 hover:underline" href={`/finance/invoices/${i.id}`}>
                      {i.number} <span className="font-normal text-slate-500">({i.billingType.toLowerCase()})</span>
                    </Link>
                    <span className="flex items-center gap-2">
                      {f.money(i.total)} <StatusBadge status={i.status} />
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>

        <div className="space-y-6">
          <Section title="Details">
            <DefinitionList
              items={[
                {
                  label: t.client.one,
                  value: can(auth, 'clients.view') ? (
                    <Link className="text-brand-700 hover:underline" href={`/clients/${project.client.id}`}>
                      {project.client.companyName}
                    </Link>
                  ) : (
                    project.client.companyName
                  ),
                },
                { label: 'Manager', value: project.manager?.name },
                { label: 'Tags', value: project.techStack.join(', ') },
                { label: 'Completed', value: project.completedAt ? f.date(project.completedAt) : null },
              ]}
            />
            {project.scopeSummary && <p className="mt-4 text-sm whitespace-pre-wrap text-slate-700">{project.scopeSummary}</p>}
          </Section>

          {manage && (
            <Section title="Edit">
              <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                <label className="text-sm">
                  <span className="font-medium text-slate-700">Status</span>
                  <PatchSelect url={url} field="status" value={project.status} label="Status" options={enumOptions(['PLANNING', 'ACTIVE', 'REVIEW', 'ON_HOLD', 'COMPLETED', 'CANCELLED'])} />
                </label>
                <label className="text-sm">
                  <span className="font-medium text-slate-700">Health</span>
                  <PatchSelect url={url} field="health" value={project.health} label="Health" options={enumOptions(['ON_TRACK', 'AT_RISK', 'DELAYED', 'BLOCKED'])} />
                </label>
              </div>
              <QuickForm
                action={url}
                method="PATCH"
                columns={1}
                submitLabel="Save"
                fields={[
                  { name: 'title', label: 'Title', required: true, defaultValue: project.title },
                  { name: 'managerId', label: 'Manager', type: 'select', options: staff, defaultValue: project.managerId },
                  ...(money ? [{ name: 'budget', label: `Value (${org.currency})`, type: 'money' as const, defaultValue: project.budget.toString() }] : []),
                  { name: 'startDate', label: 'Start', type: 'date', defaultValue: isoDay(project.startDate) },
                  { name: 'targetDate', label: 'Target date', type: 'date', defaultValue: isoDay(project.targetDate) },
                  { name: 'techStack', label: 'Tags', defaultValue: project.techStack.join(', ') },
                  { name: 'scopeSummary', label: 'Scope', type: 'textarea', defaultValue: project.scopeSummary },
                ]}
              />
            </Section>
          )}
        </div>
      </div>
    </>
  );
}
