import { notFound, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { dateOnly } from '@/lib/dates';
import { logAudit } from '@/lib/page';
import { MilestoneSchema } from '@/lib/project-schemas';

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/projects', 'projects.manage');
  const { id } = await params;
  const input = await parseBody(request, MilestoneSchema);
  const project = await auth.db.project.findFirst({ where: { id }, include: { _count: { select: { milestones: true } } } });
  if (!project) throw notFound(auth.org.terms.project.one);
  const m = await auth.db.$transaction(async (tx) => {
    const created = await tx.milestone.create({
      data: {
        organizationId: auth.org.id,
        projectId: id,
        title: input.title,
        amount: input.amount ?? '0',
        dueDate: input.dueDate ? dateOnly(input.dueDate) : null,
        sortOrder: project._count.milestones,
      },
    });
    await logAudit(tx, auth, request, { action: 'CREATE', entity: 'Milestone', entityId: created.id, summary: `Milestone ${created.title} on ${project.title}` });
    return created;
  });
  return ok(m, 201);
});
