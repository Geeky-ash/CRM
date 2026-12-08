import { PageHeader } from '@/components/PageHeader';
import { requireModule } from '@/lib/auth';
import { db } from '@/lib/db';
import { formatInr } from '@/lib/format';
import { leadScopeFor } from '@/lib/leads/access';
import { hasPermission } from '@/lib/permissions';

export const metadata = { title: 'Dashboard' };

export default async function DashboardPage() {
  const user = await requireModule('/dashboard');
  const can = (p: Parameters<typeof hasPermission>[1]) => hasPermission(user.role, p);

  const seesLeads = can('leads.view.all') || can('leads.view.own');
  const seesAllProjects = can('projects.view.all');
  const taskScope = seesAllProjects ? {} : { assignedToId: user.id };

  const [openLeads, wonLeads, activeProjects, openTasks, dueFollowUps, outstanding] = await Promise.all([
    seesLeads ? db.lead.count({ where: { ...leadScopeFor(user), stage: { notIn: ['WON', 'LOST'] } } }) : null,
    seesLeads ? db.lead.count({ where: { ...leadScopeFor(user), stage: 'WON' } }) : null,
    db.project.count({
      where: { status: 'ACTIVE', ...(seesAllProjects ? {} : { tasks: { some: { assignedToId: user.id } } }) },
    }),
    db.task.count({ where: { ...taskScope, status: { not: 'COMPLETED' } } }),
    seesLeads
      ? db.followUp.count({
          where: { status: 'PENDING', dueAt: { lte: new Date() }, ...(can('leads.view.all') ? {} : { assignedToId: user.id }) },
        })
      : null,
    can('money.view') && can('finance.view')
      ? db.invoice.aggregate({
          where: { status: { in: ['SENT', 'PARTIALLY_PAID', 'OVERDUE'] } },
          _sum: { total: true, amountPaid: true },
        })
      : null,
  ]);

  const tiles: { label: string; value: string }[] = [
    ...(openLeads !== null ? [{ label: 'Open leads', value: String(openLeads) }] : []),
    ...(wonLeads !== null ? [{ label: 'Won leads', value: String(wonLeads) }] : []),
    ...(dueFollowUps !== null ? [{ label: 'Follow-ups due', value: String(dueFollowUps) }] : []),
    { label: 'Active projects', value: String(activeProjects) },
    { label: seesAllProjects ? 'Open tasks' : 'My open tasks', value: String(openTasks) },
    ...(outstanding
      ? [{ label: 'Outstanding', value: formatInr(Number(outstanding._sum.total ?? 0) - Number(outstanding._sum.amountPaid ?? 0)) }]
      : []),
  ];

  return (
    <>
      <PageHeader title={`Welcome, ${user.name.split(' ')[0]}`} description="Your numbers at a glance." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((t) => (
          <div key={t.label} className="card p-5">
            <div className="text-sm text-slate-500">{t.label}</div>
            <div className="mt-2 text-2xl font-semibold tabular-nums">{t.value}</div>
          </div>
        ))}
      </div>
    </>
  );
}
