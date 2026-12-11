import type { Prisma } from '@prisma/client';
import { clientIp, forbidden, HttpError, notFound, ok, parseBody, route } from '@/lib/api';
import { audit } from '@/lib/audit';
import { requireModuleApi } from '@/lib/auth';
import { loadFieldDefs, validateCustomFields } from '@/lib/custom-fields';
import { leadScopeFor } from '@/lib/leads/access';
import { isAssignableMember } from '@/lib/leads/assign';
import { stageById } from '@/lib/leads/pipeline';
import { UpdateLeadSchema } from '@/lib/leads/schemas';
import { notify } from '@/lib/notify';
import { hasPermission } from '@/lib/permissions';
import { fireAutomation } from '@/lib/wa-automation';

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_request, { params }) => {
  const auth = await requireModuleApi('/leads');
  const { id } = await params;
  const lead = await auth.db.lead.findFirst({
    where: { id, ...leadScopeFor(auth) },
    include: {
      stage: true,
      assignedTo: { select: { id: true, name: true } },
      activities: { orderBy: { createdAt: 'desc' }, include: { author: { select: { name: true } } } },
      followUps: { orderBy: { dueAt: 'asc' } },
    },
  });
  if (!lead) throw notFound(auth.org.terms.lead.one);
  return ok(lead);
});

/** PATCH /api/leads/:id — edit fields, move stage, reassign, add a note. Each change is logged on the lead. */
export const PATCH = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/leads', 'leads.edit', 'leads.assign');
  const { db, org, user } = auth;
  const { id } = await params;
  const input = await parseBody(request, UpdateLeadSchema);

  const existing = await db.lead.findFirst({ where: { id, ...leadScopeFor(auth) }, include: { stage: true } });
  if (!existing) throw notFound(org.terms.lead.one);

  const editsFields = Object.keys(input).some((k) => k !== 'assignedToId');
  if (editsFields && !hasPermission(auth.role, 'leads.edit')) throw forbidden();
  if (input.assignedToId !== undefined && !hasPermission(auth.role, 'leads.assign')) throw forbidden();

  const { note, customFields: rawCustom, stageId, ...fields } = input;
  const nextStage = stageId && stageId !== existing.stageId ? await stageById(db, org.id, stageId) : null;
  if (nextStage && nextStage.pipelineId !== existing.pipelineId) throw new HttpError(400, 'That stage belongs to another pipeline.');
  if (nextStage?.kind === 'LOST' && !fields.lostReason && !existing.lostReason) {
    throw new HttpError(400, 'Give a reason when marking this as lost.');
  }
  if (fields.assignedToId && !(await isAssignableMember(db, org.id, fields.assignedToId))) {
    throw new HttpError(400, 'That person cannot be assigned work.');
  }

  const customFields =
    rawCustom === undefined
      ? undefined
      : validateCustomFields(await loadFieldDefs(db, 'LEAD'), rawCustom, existing.customFields as Record<string, unknown>, true);

  const activities: Prisma.LeadActivityCreateManyLeadInput[] = [];
  if (nextStage) {
    activities.push({ organizationId: org.id, type: 'STAGE_CHANGE', authorId: user.id, content: `Stage: ${existing.stage.name} → ${nextStage.name}` });
  }
  if (fields.assignedToId !== undefined && fields.assignedToId !== existing.assignedToId) {
    activities.push({ organizationId: org.id, type: 'ASSIGNMENT', authorId: user.id, content: 'Reassigned.' });
  }
  if (note) activities.push({ organizationId: org.id, type: 'NOTE', authorId: user.id, content: note });

  const updated = await db.$transaction(async (tx) => {
    const lead = await tx.lead.update({
      where: { id },
      data: {
        ...fields,
        ...(customFields ? { customFields: customFields as Prisma.InputJsonObject } : {}),
        ...(nextStage ? { stageId: nextStage.id, wonAt: nextStage.kind === 'WON' ? new Date() : null } : {}),
        activities: activities.length ? { createMany: { data: activities } } : undefined,
      },
      include: { stage: { select: { name: true } } },
    });
    if (nextStage) await fireAutomation(tx, org.id, 'LEAD_STAGE_CHANGED', { leadId: id, stageId: nextStage.id });
    if (fields.assignedToId && fields.assignedToId !== existing.assignedToId) {
      await notify(tx, org.id, [fields.assignedToId], {
        title: `${org.terms.lead.one} assigned to you`,
        body: lead.name,
        link: `/leads/${lead.id}`,
      });
    }
    await audit(tx, {
      organizationId: org.id,
      actorId: user.id,
      action: 'UPDATE',
      entity: 'Lead',
      entityId: id,
      summary: `Updated ${org.terms.lead.one.toLowerCase()} ${lead.name}`,
      before: { stage: existing.stage.name, assignedToId: existing.assignedToId, dealValue: existing.dealValue.toString() },
      after: { stage: lead.stage.name, assignedToId: lead.assignedToId, dealValue: lead.dealValue.toString() },
      ip: clientIp(request),
    });
    return lead;
  });

  return ok(updated);
});
