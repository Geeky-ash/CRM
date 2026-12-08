import type { Db } from '@/lib/db';

/** The active sales person holding the fewest open leads (ties: longest since last assignment wins by name order). */
export async function leastLoadedSalesRep(db: Db) {
  const reps = await db.user.findMany({
    where: { role: 'SALES', active: true },
    select: {
      id: true,
      name: true,
      _count: { select: { assignedLeads: { where: { stage: { notIn: ['WON', 'LOST'] } } } } },
    },
    orderBy: { name: 'asc' },
  });
  reps.sort((a, b) => a._count.assignedLeads - b._count.assignedLeads);
  return reps[0] ? { id: reps[0].id, name: reps[0].name } : null;
}
