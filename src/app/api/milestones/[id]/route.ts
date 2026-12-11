import { HttpError, notFound, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { dateOnly } from '@/lib/dates';
import { notify } from '@/lib/notify';
import { logAudit } from '@/lib/page';
import { MilestoneUpdateSchema } from '@/lib/project-schemas';
import { fireAutomation } from '@/lib/wa-automation';

type Ctx = { params: Promise<{ id: string }> };

/** PATCH /api/milestones/:id — edit, or move status. INVOICED and PAID are set by Finance only. */
export const PATCH = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/projects', 'projects.manage');
  const { db, org } = auth;
  const { id } = await params;
  const input = await parseBody(request, MilestoneUpdateSchema);
  const m = await db.milestone.findFirst({ where: { id }, include: { project: { include: { client: { select: { portalUserId: true } } } } } });
  if (!m) throw notFound('Milestone');
  if (input.status === 'INVOICED' || input.status === 'PAID') throw new HttpError(400, 'Raise an invoice from Finance to bill this milestone.');
  if (['INVOICED', 'PAID'].includes(m.status) && input.amount !== undefined) throw new HttpError(409, 'This milestone is already billed; its amount is fixed.');
  const updated = await db.$transaction(async (tx) => {
    const u = await tx.milestone.update({
      where: { id },
      data: {
        ...(input.title ? { title: input.title } : {}),
        ...(input.amount !== undefined ? { amount: input.amount } : {}),
        ...(input.dueDate !== undefined ? { dueDate: input.dueDate ? dateOnly(input.dueDate) : null } : {}),
        ...(input.status ? { status: input.status, approvedAt: input.status === 'APPROVED' ? new Date() : m.approvedAt } : {}),
      },
    });
    if (input.status === 'DELIVERED' && m.status !== 'DELIVERED') await fireAutomation(tx, org.id, 'MILESTONE_DELIVERED', { milestoneId: id, clientId: m.project.clientId });
    if (input.status === 'DELIVERED' && m.project.client.portalUserId) {
      await notify(tx, org.id, [m.project.client.portalUserId], { title: 'Ready for your approval', body: `${m.project.title}: ${m.title}`, link: '/portal' });
    }
    await logAudit(tx, auth, request, { action: 'UPDATE', entity: 'Milestone', entityId: id, summary: `Milestone ${u.title}: ${u.status}` });
    return u;
  });
  return ok(updated);
});

export const DELETE = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/projects', 'projects.manage');
  const { id } = await params;
  const m = await auth.db.milestone.findFirst({ where: { id } });
  if (!m) throw notFound('Milestone');
  if (['INVOICED', 'PAID'].includes(m.status)) throw new HttpError(409, 'A billed milestone cannot be deleted.');
  await auth.db.$transaction(async (tx) => {
    await tx.milestone.delete({ where: { id } });
    await logAudit(tx, auth, request, { action: 'DELETE', entity: 'Milestone', entityId: id, summary: `Deleted milestone ${m.title}` });
  });
  return ok({ id });
});
