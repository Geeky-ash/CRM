import { HttpError, notFound, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { dateOnly } from '@/lib/dates';
import { isAssignableMember } from '@/lib/leads/assign';
import { notify } from '@/lib/notify';
import { logAudit } from '@/lib/page';
import { ProjectUpdateSchema } from '@/lib/project-schemas';
import { addToProjectRooms } from '@/lib/projects';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/projects', 'projects.manage');
  const { db, org } = auth;
  const { id } = await params;
  const input = await parseBody(request, ProjectUpdateSchema);
  const existing = await db.project.findFirst({ where: { id }, include: { client: { select: { portalUserId: true } } } });
  if (!existing) throw notFound(org.terms.project.one);
  if (input.managerId && !(await isAssignableMember(db, org.id, input.managerId))) throw new HttpError(400, 'That person cannot manage work.');
  const { startDate, targetDate, ...rest } = input;

  const updated = await db.$transaction(async (tx) => {
    const p = await tx.project.update({
      where: { id },
      data: {
        ...rest,
        ...(startDate !== undefined ? { startDate: startDate ? dateOnly(startDate) : null } : {}),
        ...(targetDate !== undefined ? { targetDate: targetDate ? dateOnly(targetDate) : null } : {}),
        ...(input.status === 'COMPLETED' && existing.status !== 'COMPLETED' ? { completedAt: new Date() } : {}),
        ...(input.status && input.status !== 'COMPLETED' ? { completedAt: null } : {}),
      },
    });
    if (input.managerId && input.managerId !== existing.managerId) {
      await addToProjectRooms(tx, org.id, id, input.managerId, ['PROJECT_INTERNAL', 'PROJECT_CLIENT']);
      await notify(tx, org.id, [input.managerId], { title: `${org.terms.project.one} assigned`, body: `You manage ${p.title}.`, link: `/projects/${id}` });
    }
    if (input.status && input.status !== existing.status && existing.client.portalUserId) {
      await notify(tx, org.id, [existing.client.portalUserId], { title: `${p.title}: ${input.status.toLowerCase().replace('_', ' ')}`, body: 'Status updated.', link: '/portal' });
    }
    await logAudit(tx, auth, request, {
      action: 'UPDATE',
      entity: 'Project',
      entityId: id,
      summary: `Updated ${p.title}`,
      before: { status: existing.status, health: existing.health },
      after: { status: p.status, health: p.health },
    });
    return p;
  });
  return ok(updated);
});
