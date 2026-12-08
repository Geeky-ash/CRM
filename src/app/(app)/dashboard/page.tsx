import { PageHeader } from '@/components/PageHeader';
import { requireModule } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { leadScopeFor } from '@/lib/leads/access';
import { modulesFor } from '@/lib/modules';
import { hasPermission } from '@/lib/permissions';

export const metadata = { title: 'Dashboard' };

export default async function DashboardPage() {
  const auth = await requireModule('/dashboard');
  const { db, org, user } = auth;
  const terms = org.terms;
  const can = (p: Parameters<typeof hasPermission>[1]) => hasPermission(auth.role, p);
  const on = (key: string) => modulesFor(auth.role, org).some((m) => m.key === key);

  const seesLeads = on('leads');
  const seesProjects = on('projects');
  const seesAllProjects = can('projects.view.all');
  const taskScope = seesAllProjects ? {} : { assignedToId: user.id };

  const [openLeads, wonLeads, activeProjects, openTasks, dueFollowUps, outstanding] = await Promise.all([
    seesLeads ? db.lead.count({ where: { ...leadScopeFor(auth), stage: { kind: 'OPEN' } } }) : null,
    seesLeads ? db.lead.count({ where: { ...leadScopeFor(auth), stage: { kind: 'WON' } } }) : null,
    seesProjects
      ? db.project.count({
          where: { status: 'ACTIVE', ...(seesAllProjects ? {} : { tasks: { some: { assignedToId: user.id } } }) },
        })
      : null,
    seesProjects ? db.task.count({ where: { ...taskScope, status: { not: 'COMPLETED' } } }) : null,
    seesLeads
      ? db.followUp.count({
          where: { status: 'PENDING', dueAt: { lte: new Date() }, ...(can('leads.view.all') ? {} : { assignedToId: user.id }) },
        })
      : null,
    on('finance') && can('money.view')
      ? db.invoice.aggregate({
          where: { status: { in: ['SENT', 'PARTIALLY_PAID', 'OVERDUE'] } },
          _sum: { total: true, amountPaid: true },
        })
      : null,
  ]);

  const tiles: { label: string; value: string }[] = [
    ...(openLeads !== null ? [{ label: `Open ${terms.lead.many.toLowerCase()}`, value: String(openLeads) }] : []),
    ...(wonLeads !== null ? [{ label: `Won ${terms.lead.many.toLowerCase()}`, value: String(wonLeads) }] : []),
    ...(dueFollowUps !== null ? [{ label: 'Follow-ups due', value: String(dueFollowUps) }] : []),
    ...(activeProjects !== null ? [{ label: `Active ${terms.project.many.toLowerCase()}`, value: String(activeProjects) }] : []),
    ...(openTasks !== null
      ? [{ label: seesAllProjects ? `Open ${terms.task.many.toLowerCase()}` : `My open ${terms.task.many.toLowerCase()}`, value: String(openTasks) }]
      : []),
    ...(outstanding
      ? [{ label: 'Outstanding', value: formatMoney(Number(outstanding._sum.total ?? 0) - Number(outstanding._sum.amountPaid ?? 0), org.currency, org.country) }]
      : []),
  ];

  return (
    <>
      <PageHeader title={`Welcome, ${user.name.split(' ')[0]}`} description={`${org.name} at a glance.`} />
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
