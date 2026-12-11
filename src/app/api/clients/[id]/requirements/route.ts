import { z } from 'zod';
import { forbidden, notFound, ok, parseBody, route } from '@/lib/api';
import { requireAuth } from '@/lib/auth';
import { dateOnly } from '@/lib/dates';
import { notify } from '@/lib/notify';
import { logAudit } from '@/lib/page';
import { hasPermission } from '@/lib/permissions';
import { optionalDate, optionalId, optionalMoney, optionalText, requiredText, tags } from '@/lib/validators';

type Ctx = { params: Promise<{ id: string }> };

const Schema = z.object({
  scopeSummary: requiredText(5000, 'Scope'),
  deliverables: optionalText(5000),
  techStack: tags,
  budget: optionalMoney,
  targetDate: optionalDate,
  projectId: optionalId,
});

/**
 * POST /api/clients/:id/requirements — a requirement form, written by staff or by the client in
 * the portal. The other side approves it; a new form for the same project counts as a revision.
 */
export const POST = route<Ctx>(async (request, { params }) => {
  const auth = await requireAuth();
  const { db, org, user } = auth;
  const { id } = await params;
  const client = await db.client.findFirst({ where: { id } });
  if (!client) throw notFound(org.terms.client.one);
  const isPortal = auth.role === 'CLIENT';
  if (isPortal ? client.portalUserId !== user.id : !hasPermission(auth.role, 'clients.manage')) throw forbidden();
  const input = await parseBody(request, Schema);
  if (input.projectId && !(await db.project.findFirst({ where: { id: input.projectId, clientId: id } }))) throw notFound(org.terms.project.one);

  const form = await db.$transaction(async (tx) => {
    const previous = input.projectId ? await tx.requirementForm.count({ where: { clientId: id, projectId: input.projectId } }) : 0;
    const created = await tx.requirementForm.create({
      data: {
        organizationId: org.id,
        clientId: id,
        projectId: input.projectId ?? null,
        scopeSummary: input.scopeSummary,
        deliverables: input.deliverables,
        techStack: input.techStack,
        budget: input.budget,
        targetDate: input.targetDate ? dateOnly(input.targetDate) : null,
        revision: previous + 1,
      },
    });
    if (isPortal) {
      const managers = await tx.membership.findMany({ where: { role: { in: ['ADMIN', 'PROJECT_MANAGER'] }, status: 'ACTIVE' }, select: { userId: true } });
      await notify(tx, org.id, [client.accountManagerId, ...managers.map((m) => m.userId)], {
        title: 'New requirements submitted',
        body: `${client.companyName} sent requirements for review.`,
        link: `/clients/${id}`,
      });
    } else if (client.portalUserId) {
      await notify(tx, org.id, [client.portalUserId], { title: 'Requirements to review', body: 'Please review and approve the requirements.', link: '/portal' });
    }
    await logAudit(tx, auth, request, { action: 'CREATE', entity: 'RequirementForm', entityId: created.id, summary: `Requirements for ${client.companyName} (rev ${created.revision})` });
    return created;
  });
  return ok(form, 201);
});
