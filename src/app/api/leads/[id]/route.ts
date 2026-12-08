import type { Prisma } from '@prisma/client';
import { clientIp, forbidden, HttpError, notFound, ok, parseBody, route } from '@/lib/api';
import { audit } from '@/lib/audit';
import { requirePermission } from '@/lib/auth';
import { db } from '@/lib/db';
import { leadScopeFor } from '@/lib/leads/access';
import { STAGE_LABELS, UpdateLeadSchema } from '@/lib/leads/schemas';
import { notify } from '@/lib/notify';
import { hasPermission } from '@/lib/permissions';

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_request, { params }) => {
  const user = await requirePermission('leads.view.own', 'leads.view.all');
  const { id } = await params;
  const lead = await db.lead.findFirst({
    where: { id, ...leadScopeFor(user) },
    include: {
      assignedTo: { select: { id: true, name: true } },
      activities: { orderBy: { createdAt: 'desc' }, include: { author: { select: { name: true } } } },
      followUps: { orderBy: { dueAt: 'asc' } },
    },
  });
  if (!lead) throw notFound('Lead');
  return ok(lead);
});

/** PATCH /api/leads/:id — edit fields, move stage, reassign, add a note. Each change is logged on the lead. */
export const PATCH = route<Ctx>(async (request, { params }) => {
  const user = await requirePermission('leads.edit', 'leads.assign');
  const { id } = await params;
  const input = await parseBody(request, UpdateLeadSchema);

  const existing = await db.lead.findFirst({ where: { id, ...leadScopeFor(user) } });
  if (!existing) throw notFound('Lead');

  const editsFields = Object.keys(input).some((k) => k !== 'assignedToId');
  if (editsFields && !hasPermission(user.role, 'leads.edit')) throw forbidden();
  if (input.assignedToId !== undefined && !hasPermission(user.role, 'leads.assign')) throw forbidden();
  if (input.stage === 'WON' && !existing.projectId) {
    throw new HttpError(400, 'Use “Convert to client” to mark a lead as won.');
  }
  if (input.stage === 'LOST' && !input.lostReason && !existing.lostReason) {
    throw new HttpError(400, 'Give a reason when marking a lead as lost.');
  }

  const { note, ...fields } = input;
  const activities: Prisma.LeadActivityCreateManyLeadInput[] = [];
  if (fields.stage && fields.stage !== existing.stage) {
    activities.push({ type: 'STAGE_CHANGE', authorId: user.id, content: `Stage: ${STAGE_LABELS[existing.stage]} → ${STAGE_LABELS[fields.stage]}` });
  }
  if (fields.assignedToId !== undefined && fields.assignedToId !== existing.assignedToId) {
    activities.push({ type: 'ASSIGNMENT', authorId: user.id, content: 'Lead reassigned.' });
  }
  if (note) activities.push({ type: 'NOTE', authorId: user.id, content: note });

  const updated = await db.$transaction(async (tx) => {
    if (fields.assignedToId) {
      const assignee = await tx.user.findFirst({ where: { id: fields.assignedToId, active: true, role: { not: 'CLIENT' } } });
      if (!assignee) throw new HttpError(400, 'That person cannot be assigned leads.');
    }
    const lead = await tx.lead.update({
      where: { id },
      data: { ...fields, activities: activities.length ? { createMany: { data: activities } } : undefined },
    });
    if (fields.assignedToId && fields.assignedToId !== existing.assignedToId) {
      await notify(tx, [fields.assignedToId], { title: 'Lead assigned to you', body: lead.name, link: `/leads/${lead.id}` });
    }
    await audit(tx, {
      actorId: user.id,
      action: 'UPDATE',
      entity: 'Lead',
      entityId: id,
      summary: `Updated lead ${lead.name}`,
      before: { stage: existing.stage, assignedToId: existing.assignedToId, dealValue: existing.dealValue.toString() },
      after: { stage: lead.stage, assignedToId: lead.assignedToId, dealValue: lead.dealValue.toString() },
      ip: clientIp(request),
    });
    return lead;
  });

  return ok(updated);
});
