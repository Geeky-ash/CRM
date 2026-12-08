import type { Db } from '@/lib/db';

/** The company's active sales person holding the fewest open leads (ties broken by name). */
export async function leastLoadedSalesRep(db: Db, organizationId: string) {
  const reps = await db.membership.findMany({
    where: { organizationId, role: 'SALES', status: 'ACTIVE', user: { active: true } },
    select: { userId: true, user: { select: { name: true } } },
    orderBy: { user: { name: 'asc' } },
  });
  if (!reps.length) return null;

  const counts = await db.lead.groupBy({
    by: ['assignedToId'],
    where: { organizationId, assignedToId: { in: reps.map((r) => r.userId) }, stage: { kind: 'OPEN' } },
    _count: { _all: true },
  });
  const load = new Map(counts.map((c) => [c.assignedToId, c._count._all]));
  const best = reps.reduce((a, b) => ((load.get(b.userId) ?? 0) < (load.get(a.userId) ?? 0) ? b : a));
  return { id: best.userId, name: best.user.name };
}

/** True if the user is an active, non-client member of the company (safe to assign work to). */
export async function isAssignableMember(db: Db, organizationId: string, userId: string) {
  const m = await db.membership.findFirst({
    where: { organizationId, userId, status: 'ACTIVE', role: { not: 'CLIENT' }, user: { active: true } },
    select: { id: true },
  });
  return Boolean(m);
}
