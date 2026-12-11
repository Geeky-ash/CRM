import { HttpError, notFound, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { dateOnly } from '@/lib/dates';
import { isAssignableMember } from '@/lib/leads/assign';
import { notify } from '@/lib/notify';
import { logAudit } from '@/lib/page';
import { TaskSchema } from '@/lib/project-schemas';
import { addToProjectRooms } from '@/lib/projects';

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/projects', 'projects.manage');
  const { db, org } = auth;
  const { id } = await params;
  const input = await parseBody(request, TaskSchema);
  const project = await db.project.findFirst({ where: { id } });
  if (!project) throw notFound(org.terms.project.one);
  if (input.assignedToId && !(await isAssignableMember(db, org.id, input.assignedToId))) throw new HttpError(400, 'That person cannot be assigned work.');
  const task = await db.$transaction(async (tx) => {
    const t = await tx.task.create({
      data: {
        organizationId: org.id,
        projectId: id,
        title: input.title,
        description: input.description,
        assignedToId: input.assignedToId ?? null,
        priority: input.priority,
        dueDate: input.dueDate ? dateOnly(input.dueDate) : null,
        estimatedHours: input.estimatedHours ?? 0,
      },
    });
    if (input.assignedToId) {
      await addToProjectRooms(tx, org.id, id, input.assignedToId, ['PROJECT_INTERNAL']);
      if (input.assignedToId !== auth.user.id) {
        await notify(tx, org.id, [input.assignedToId], { title: `New ${org.terms.task.one.toLowerCase()}`, body: `${t.title} (${project.title})`, link: `/projects/${id}` });
      }
    }
    if (project.status === 'PLANNING') await tx.project.update({ where: { id }, data: { status: 'ACTIVE' } });
    await logAudit(tx, auth, request, { action: 'CREATE', entity: 'Task', entityId: t.id, summary: `${org.terms.task.one} ${t.title} on ${project.title}` });
    return t;
  });
  return ok(task, 201);
});
