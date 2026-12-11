import type { Prisma } from '@prisma/client';
import { clientIp, forbidden, HttpError, ok, parseBody, route } from '@/lib/api';
import { audit } from '@/lib/audit';
import { requireModuleApi } from '@/lib/auth';
import { loadFieldDefs, validateCustomFields } from '@/lib/custom-fields';
import { leadScopeFor } from '@/lib/leads/access';
import { isAssignableMember, leastLoadedSalesRep } from '@/lib/leads/assign';
import { defaultPipeline } from '@/lib/leads/pipeline';
import { CreateLeadSchema, ListLeadsQuery } from '@/lib/leads/schemas';
import { notify } from '@/lib/notify';
import { hasPermission } from '@/lib/permissions';
import { fireAutomation } from '@/lib/wa-automation';

/** GET /api/leads?page=&pageSize=&stageId=&q= — paginated, scoped to the company and to what the member may see. */
export const GET = route(async (request) => {
  const auth = await requireModuleApi('/leads');
  const query = ListLeadsQuery.parse(Object.fromEntries(new URL(request.url).searchParams));

  const where: Prisma.LeadWhereInput = {
    ...leadScopeFor(auth),
    ...(query.stageId ? { stageId: query.stageId } : {}),
    ...(query.q
      ? {
          OR: [
            { name: { contains: query.q, mode: 'insensitive' } },
            { company: { contains: query.q, mode: 'insensitive' } },
            { email: { contains: query.q, mode: 'insensitive' } },
            { phone: { contains: query.q } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    auth.db.lead.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      include: { assignedTo: { select: { id: true, name: true } }, stage: { select: { id: true, name: true, kind: true } } },
    }),
    auth.db.lead.count({ where }),
  ]);

  return ok({ items, total, page: query.page, pageSize: query.pageSize });
});

/** POST /api/leads — create a lead. Sales people own what they create; others may pick or auto-assign. */
export const POST = route(async (request) => {
  const auth = await requireModuleApi('/leads', 'leads.create');
  const { db, org, user } = auth;
  const input = await parseBody(request, CreateLeadSchema);

  const canAssign = hasPermission(auth.role, 'leads.assign');
  if (input.assignedToId && !canAssign) throw forbidden();

  const customFields = validateCustomFields(await loadFieldDefs(db, 'LEAD'), input.customFields);

  const lead = await db.$transaction(async (tx) => {
    const pipeline = await defaultPipeline(tx, org.id);
    const stage = input.stageId ? pipeline.stages.find((s) => s.id === input.stageId) : pipeline.stages.find((s) => s.kind === 'OPEN');
    if (!stage) throw new HttpError(400, 'Unknown stage.');

    let assigneeId: string | null = input.assignedToId ?? null;
    if (!canAssign) assigneeId = user.id;
    else if (assigneeId && !(await isAssignableMember(tx, org.id, assigneeId))) throw new HttpError(400, 'That person cannot be assigned work.');
    // No sales staff yet (e.g. a one-person company): the creator owns it.
    else if (!assigneeId) assigneeId = (await leastLoadedSalesRep(tx, org.id))?.id ?? user.id;

    const created = await tx.lead.create({
      data: {
        organizationId: org.id,
        pipelineId: pipeline.id,
        stageId: stage.id,
        name: input.name,
        company: input.company,
        email: input.email,
        phone: input.phone,
        source: input.source,
        requirements: input.requirements,
        dealValue: input.dealValue ?? '0',
        assignedToId: assigneeId,
        customFields: customFields as Prisma.InputJsonObject,
        wonAt: stage.kind === 'WON' ? new Date() : null,
        activities: {
          create: { organizationId: org.id, type: 'SYSTEM', authorId: user.id, content: `${org.terms.lead.one} created by ${user.name}.` },
        },
      },
    });

    await fireAutomation(tx, org.id, 'LEAD_CREATED', { leadId: created.id });
    if (assigneeId && assigneeId !== user.id) {
      await notify(tx, org.id, [assigneeId], {
        type: 'INFO',
        title: `New ${org.terms.lead.one.toLowerCase()} assigned`,
        body: `${created.name} was assigned to you.`,
        link: `/leads/${created.id}`,
      });
    }
    await audit(tx, {
      organizationId: org.id,
      actorId: user.id,
      action: 'CREATE',
      entity: 'Lead',
      entityId: created.id,
      summary: `Created ${org.terms.lead.one.toLowerCase()} ${created.name}`,
      ip: clientIp(request),
    });
    return created;
  });

  return ok(lead, 201);
});
