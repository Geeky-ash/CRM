import { AlertCircle, ArrowRight, CalendarClock, UserX } from 'lucide-react';
import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { requireModule } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { leadScopeFor } from '@/lib/leads/access';
import { defaultPipeline } from '@/lib/leads/pipeline';
import { modulesFor } from '@/lib/modules';
import { hasPermission } from '@/lib/permissions';

export const metadata = { title: 'Dashboard' };

export default async function DashboardPage() {
  const auth = await requireModule('/dashboard');
  const { db, org, user } = auth;
  const terms = org.terms;
  const can = (p: Parameters<typeof hasPermission>[1]) => hasPermission(auth.role, p);
  const on = (key: string) => modulesFor(auth.role, org).some((m) => m.key === key);
  const money = (v: number) => formatMoney(v, org.currency, org.country);

  const seesLeads = on('leads');
  const seesProjects = on('projects');
  const seesAllProjects = can('projects.view.all');
  const seesMoney = on('finance') && can('money.view');

  const pipeline = seesLeads ? await defaultPipeline(db, org.id) : null;
  const scope = seesLeads ? { ...leadScopeFor(auth), pipelineId: pipeline!.id } : {};

  const [byStage, dueFollowUps, unassigned, activeProjects, openTasks, outstanding] = await Promise.all([
    seesLeads ? db.lead.groupBy({ by: ['stageId'], where: scope, _count: { _all: true }, _sum: { dealValue: true } }) : [],
    seesLeads
      ? db.followUp.count({
          where: { status: 'PENDING', dueAt: { lte: new Date() }, ...(can('leads.view.all') ? {} : { assignedToId: user.id }) },
        })
      : 0,
    seesLeads && can('leads.assign') ? db.lead.count({ where: { ...scope, assignedToId: null, stage: { kind: 'OPEN' } } }) : 0,
    seesProjects
      ? db.project.count({ where: { status: 'ACTIVE', ...(seesAllProjects ? {} : { tasks: { some: { assignedToId: user.id } } }) } })
      : null,
    seesProjects ? db.task.count({ where: { ...(seesAllProjects ? {} : { assignedToId: user.id }), status: { not: 'COMPLETED' } } }) : null,
    seesMoney
      ? db.invoice.aggregate({ where: { status: { in: ['SENT', 'PARTIALLY_PAID', 'OVERDUE'] } }, _sum: { total: true, amountPaid: true } })
      : null,
  ]);

  // Today's agenda: my follow-ups due by the end of today, and my open tasks by due date.
  const endOfToday = new Date(Date.now() + 86_400_000);
  const [agendaFollowUps, agendaTasks] = await Promise.all([
    seesLeads
      ? db.followUp.findMany({
          where: { status: 'PENDING', assignedToId: user.id, dueAt: { lte: endOfToday } },
          orderBy: { dueAt: 'asc' },
          take: 8,
          select: { id: true, dueAt: true, notes: true, lead: { select: { id: true, name: true, phone: true } } },
        })
      : [],
    seesProjects
      ? db.task.findMany({
          where: { assignedToId: user.id, status: { not: 'COMPLETED' } },
          orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
          take: 8,
          select: { id: true, title: true, dueDate: true, status: true, projectId: true, project: { select: { title: true } } },
        })
      : [],
  ]);
  const timeFmt = new Intl.DateTimeFormat('en-IN', { timeZone: org.timezone, hour: 'numeric', minute: '2-digit' });
  const dayFmt = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short' });
  const nowMs = Date.now();

  const rows = (pipeline?.stages ?? []).map((s) => {
    const g = byStage.find((x) => x.stageId === s.id);
    return { ...s, count: g?._count._all ?? 0, value: Number(g?._sum.dealValue ?? 0) };
  });
  const open = rows.filter((r) => r.kind === 'OPEN');
  const openValue = open.reduce((a, r) => a + r.value, 0);
  const forecast = open.reduce((a, r) => a + (r.value * r.probability) / 100, 0);
  const maxValue = Math.max(1, ...rows.map((r) => r.value));
  const won = rows.filter((r) => r.kind === 'WON').reduce((a, r) => a + r.count, 0);

  const attention = [
    dueFollowUps > 0 && { icon: CalendarClock, text: `${dueFollowUps} follow-up${dueFollowUps === 1 ? '' : 's'} due`, href: '/leads' },
    unassigned > 0 && {
      icon: UserX,
      text: `${unassigned} ${(unassigned === 1 ? terms.lead.one : terms.lead.many).toLowerCase()} without an owner`,
      href: '/leads',
    },
  ].filter(Boolean) as { icon: typeof AlertCircle; text: string; href: string }[];

  const facts: { label: string; value: string }[] = [
    ...(activeProjects !== null ? [{ label: `Active ${terms.project.many.toLowerCase()}`, value: String(activeProjects) }] : []),
    ...(openTasks !== null ? [{ label: seesAllProjects ? `Open ${terms.task.many.toLowerCase()}` : `My open ${terms.task.many.toLowerCase()}`, value: String(openTasks) }] : []),
    ...(outstanding
      ? [{ label: 'Outstanding invoices', value: money(Number(outstanding._sum.total ?? 0) - Number(outstanding._sum.amountPaid ?? 0)) }]
      : []),
  ];

  return (
    <>
      <PageHeader title={`Welcome, ${user.name.split(' ')[0]}`} description={`${org.name} at a glance.`} />

      <div className="grid gap-6 lg:grid-cols-3">
        {pipeline && (
          <section className="card p-6 lg:col-span-2" aria-labelledby="pipeline-heading">
            <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
              <div>
                <h2 id="pipeline-heading" className="text-sm font-medium text-slate-500">
                  Open pipeline
                </h2>
                <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{money(openValue)}</p>
                <p className="mt-1 text-sm text-slate-500">
                  {open.reduce((a, r) => a + r.count, 0)} open {terms.lead.many.toLowerCase()} · {won} won
                </p>
              </div>
              <div className="sm:text-right">
                <p className="text-sm text-slate-500">Weighted forecast</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-slate-700">{money(forecast)}</p>
              </div>
            </div>

            <ul className="mt-6 space-y-1">
              {rows.map((r) => (
                <li key={r.id}>
                  <Link
                    href={`/leads?stage=${r.id}`}
                    title={`${r.name}: ${r.count} · ${money(r.value)}${r.kind === 'OPEN' ? ` · ${r.probability}% likely` : ''}`}
                    className="group grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 rounded-lg px-2 py-1.5 hover:bg-slate-50 sm:grid-cols-[minmax(7rem,11rem)_1fr_auto]"
                  >
                    <span className="truncate text-sm text-slate-700">{r.name}</span>
                    <span className="order-last col-span-2 h-2 rounded bg-slate-100 sm:order-none sm:col-span-1">
                      <span
                        className={`block h-2 rounded ${r.kind === 'LOST' ? 'bg-slate-300' : 'bg-brand-500 group-hover:bg-brand-600'}`}
                        style={{ width: r.value ? `${Math.max(2, (r.value / maxValue) * 100)}%` : 0 }}
                      />
                    </span>
                    <span className="text-right text-sm whitespace-nowrap tabular-nums text-slate-600 sm:w-40">
                      <span className="text-slate-400">{r.count} · </span>
                      {money(r.value)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="space-y-6">
          {seesLeads && (
            <section className="card p-6" aria-labelledby="attention-heading">
              <h2 id="attention-heading" className="text-sm font-medium text-slate-500">
                Needs attention
              </h2>
              {attention.length === 0 ? (
                <p className="mt-3 text-sm text-slate-600">You’re all caught up: no follow-ups due and every {terms.lead.one.toLowerCase()} has an owner.</p>
              ) : (
                <ul className="mt-3 space-y-1">
                  {attention.map((a) => (
                    <li key={a.text}>
                      <Link href={a.href} className="group flex items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-slate-50">
                        <a.icon className="h-4 w-4 shrink-0 text-amber-600" aria-hidden />
                        <span className="flex-1 text-slate-800">{a.text}</span>
                        <ArrowRight className="h-4 w-4 text-slate-300 group-hover:text-slate-500" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {facts.length > 0 && (
            <section className="card p-6">
              <dl className="divide-y divide-slate-100">
                {facts.map((f) => (
                  <div key={f.label} className="flex items-baseline justify-between py-2.5 first:pt-0 last:pb-0">
                    <dt className="text-sm text-slate-500">{f.label}</dt>
                    <dd className="text-sm font-semibold tabular-nums">{f.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
      </div>

      {(agendaFollowUps.length > 0 || agendaTasks.length > 0) && (
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          {agendaFollowUps.length > 0 && (
            <section className="card p-6" aria-labelledby="calls-heading">
              <h2 id="calls-heading" className="text-sm font-medium text-slate-500">
                Your follow-ups today
              </h2>
              <ul className="mt-3 divide-y divide-slate-100">
                {agendaFollowUps.map((x) => {
                  const late = x.dueAt.getTime() < nowMs;
                  return (
                    <li key={x.id}>
                      <Link href={`/leads/${x.lead.id}`} className="group flex items-center gap-3 py-2.5 text-sm">
                        <span className={`w-16 shrink-0 tabular-nums ${late ? 'font-medium text-rose-600' : 'text-slate-500'}`}>{late && x.dueAt.getTime() < nowMs - 86_400_000 ? dayFmt.format(x.dueAt) : timeFmt.format(x.dueAt)}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-slate-800 group-hover:text-brand-700">{x.lead.name}</span>
                          {x.notes && <span className="block truncate text-xs text-slate-500">{x.notes}</span>}
                        </span>
                        {x.lead.phone && <span className="shrink-0 text-xs text-slate-400 tabular-nums">{x.lead.phone}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {agendaTasks.length > 0 && (
            <section className="card p-6" aria-labelledby="tasks-heading">
              <h2 id="tasks-heading" className="text-sm font-medium text-slate-500">
                Your open tasks
              </h2>
              <ul className="mt-3 divide-y divide-slate-100">
                {agendaTasks.map((x) => {
                  const late = x.dueDate && x.dueDate.getTime() < nowMs - 86_400_000;
                  return (
                    <li key={x.id}>
                      <Link href={`/projects/${x.projectId}`} className="group flex items-center gap-3 py-2.5 text-sm">
                        <span className={`w-16 shrink-0 tabular-nums ${late ? 'font-medium text-rose-600' : 'text-slate-500'}`}>{x.dueDate ? dayFmt.format(x.dueDate) : '—'}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-slate-800 group-hover:text-brand-700">{x.title}</span>
                          <span className="block truncate text-xs text-slate-500">{x.project.title}</span>
                        </span>
                        <span className="shrink-0 text-xs text-slate-400">{x.status.charAt(0) + x.status.slice(1).toLowerCase().replace('_', ' ')}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      )}
    </>
  );
}
