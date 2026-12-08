import type { Prisma } from '@prisma/client';
import { clientIp, forbidden, ok, parseBody, route } from '@/lib/api';
import { audit } from '@/lib/audit';
import { requirePermission } from '@/lib/auth';
import { db } from '@/lib/db';
import { leadScopeFor } from '@/lib/leads/access';
import { leastLoadedSalesRep } from '@/lib/leads/assign';
import { CreateLeadSchema, ListLeadsQuery } from '@/lib/leads/schemas';
import { notify } from '@/lib/notify';
import { hasPermission } from '@/lib/permissions';

/** GET /api/leads?page=&pageSize=&stage=&q= — paginated, scoped to what the user may see. */
export const GET = route(async (request) => {
  const user = await requirePermission('leads.view.own', 'leads.view.all');
  const query = ListLeadsQuery.parse(Object.fromEntries(new URL(request.url).searchParams));

  const where: Prisma.LeadWhereInput = {
    ...leadScopeFor(user),
    ...(query.stage ? { stage: query.stage } : {}),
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
    db.lead.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      include: { assignedTo: { select: { id: true, name: true } } },
    }),
    db.lead.count({ where }),
  ]);

  return ok({ items, total, page: query.page, pageSize: query.pageSize });
});

/** POST /api/leads — create a lead. Sales people own what they create; others may pick or auto-assign. */
export const POST = route(async (request) => {
  const user = await requirePermission('leads.create');
  const input = await parseBody(request, CreateLeadSchema);

  const canAssign = hasPermission(user.role, 'leads.assign');
  if (input.assignedToId && !canAssign) throw forbidden();

  const lead = await db.$transaction(async (tx) => {
    let assigneeId: string | null = input.assignedToId ?? null;
    if (!canAssign) assigneeId = user.id;
    else if (!assigneeId) assigneeId = (await leastLoadedSalesRep(tx))?.id ?? null;

    const created = await tx.lead.create({
      data: {
        name: input.name,
        company: input.company,
        email: input.email,
        phone: input.phone,
        source: input.source,
        requirements: input.requirements,
        dealValue: input.dealValue ?? '0',
        assignedToId: assigneeId,
        activities: { create: { type: 'SYSTEM', authorId: user.id, content: `Lead created by ${user.name}.` } },
      },
    });

    if (assigneeId && assigneeId !== user.id) {
      await notify(tx, [assigneeId], { type: 'INFO', title: 'New lead assigned', body: `${created.name} was assigned to you.`, link: `/leads/${created.id}` });
    }
    await audit(tx, {
      actorId: user.id,
      action: 'CREATE',
      entity: 'Lead',
      entityId: created.id,
      summary: `Created lead ${created.name}`,
      ip: clientIp(request),
    });
    return created;
  });

  return ok(lead, 201);
});
