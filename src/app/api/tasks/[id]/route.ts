import { Prisma } from '@prisma/client';
import { forbidden, HttpError, notFound, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { dateOnly } from '@/lib/dates';
import { isAssignableMember } from '@/lib/leads/assign';
import { notify } from '@/lib/notify';
import { logAudit, projectScopeFor } from '@/lib/page';
import { hasPermission } from '@/lib/permissions';
import { TaskUpdateSchema } from '@/lib/project-schemas';
import { addToProjectRooms } from '@/lib/projects';

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH /api/tasks/:id — managers change anything; the assignee may move status and log hours.
 * Moving to REVIEW tells the project manager.
 */
export const PATCH = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/projects', 'projects.manage', 'tasks.update.own');
  const { db, org, user } = auth;
  const { id } = await params;
  const input = await parseBody(request, TaskUpdateSchema);
  const task = await db.task.findFirst({ where: { id, project: projectScopeFor(auth) }, include: { project: { select: { title: true, managerId: true } } } });
  if (!task) throw notFound(org.terms.task.one);

  const manager = hasPermission(auth.role, 'projects.manage');
  const ownOnly = Object.keys(input).every((k) => k === 'status' || k === 'logHours');
  if (!manager && !(ownOnly && task.assignedToId === user.id)) throw forbidden();
  if (input.assignedToId && !(await isAssignableMember(db, org.id, input.assignedToId))) throw new HttpError(400, 'That person cannot be assigned work.');

  const { logHours, dueDate, ...rest } = input;
  const updated = await db.$transaction(async (tx) => {
    const t = await tx.task.update({
      where: { id },
      data: {
        ...rest,
        ...(dueDate !== undefined ? { dueDate: dueDate ? dateOnly(dueDate) : null } : {}),
        ...(logHours ? { loggedHours: task.loggedHours.add(new Prisma.Decimal(logHours)) } : {}),
        ...(input.status ? { completedAt: input.status === 'COMPLETED' ? new Date() : null } : {}),
      },
    });
    if (input.assignedToId && input.assignedToId !== task.assignedToId) {
      await addToProjectRooms(tx, org.id, task.projectId, input.assignedToId, ['PROJECT_INTERNAL']);
      await notify(tx, org.id, [input.assignedToId], { title: `${org.terms.task.one} assigned`, body: `${t.title} (${task.project.title})`, link: `/projects/${task.projectId}` });
    }
    if (input.status === 'REVIEW' && task.status !== 'REVIEW') {
      await notify(tx, org.id, [task.project.managerId].filter((m) => m !== user.id), { title: 'Ready for review', body: `${t.title} (${task.project.title})`, link: `/projects/${task.projectId}` });
    }
    await logAudit(tx, auth, request, { action: 'UPDATE', entity: 'Task', entityId: id, summary: `${org.terms.task.one} ${t.title}: ${t.status}` });
    return t;
  });
  return ok(updated);
});

export const DELETE = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/projects', 'projects.manage');
  const { id } = await params;
  const task = await auth.db.task.findFirst({ where: { id } });
  if (!task) throw notFound(auth.org.terms.task.one);
  await auth.db.$transaction(async (tx) => {
    await tx.task.delete({ where: { id } });
    await logAudit(tx, auth, request, { action: 'DELETE', entity: 'Task', entityId: id, summary: `Deleted ${task.title}` });
  });
  return ok({ id });
});
