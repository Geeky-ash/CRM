import { z } from 'zod';
import { HttpError, notFound, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { isModuleEnabled } from '@/lib/modules';
import { leadScopeFor } from '@/lib/leads/access';
import { logAudit } from '@/lib/page';
import { createProject } from '@/lib/projects';
import { optionalId, optionalText } from '@/lib/validators';
import { fireAutomation } from '@/lib/wa-automation';

type Ctx = { params: Promise<{ id: string }> };

const Schema = z.object({
  projectTitle: optionalText(160),
  managerId: optionalId,
  createProject: z.boolean().default(true),
});

/**
 * POST /api/leads/:id/convert — turns a lead into a client (reusing one with the same email) and,
 * when Projects is on, a project with milestones from its deal value. The lead moves to the won
 * stage. Converting twice is refused.
 */
export const POST = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/leads', 'leads.convert');
  const { db, org, user } = auth;
  const { id } = await params;
  const input = await parseBody(request, Schema);

  const lead = await db.lead.findFirst({ where: { id, ...leadScopeFor(auth) }, include: { stage: true } });
  if (!lead) throw notFound(org.terms.lead.one);
  if (lead.clientId) throw new HttpError(409, `This ${org.terms.lead.one.toLowerCase()} is already converted.`);

  const result = await db.$transaction(async (tx) => {
    const existing = lead.email ? await tx.client.findFirst({ where: { email: lead.email } }) : null;
    const client =
      existing ??
      (await tx.client.create({
        data: {
          organizationId: org.id,
          companyName: lead.company || lead.name,
          contactName: lead.name,
          email: lead.email,
          phone: lead.phone,
          accountManagerId: lead.assignedToId,
          notes: lead.requirements,
        },
      }));

    let projectId: string | null = null;
    if (input.createProject && isModuleEnabled(org, 'projects')) {
      const project = await createProject(
        tx,
        org,
        {
          clientId: client.id,
          title: input.projectTitle || `${client.companyName}: ${lead.requirements?.slice(0, 60) || org.terms.project.one}`,
          managerId: input.managerId ?? null,
          budget: lead.dealValue.toString(),
          scopeSummary: lead.requirements ?? undefined,
          withMilestones: true,
        },
        user.id
      );
      projectId = project.id;
    }

    const won = lead.stage.kind === 'WON' ? null : await tx.pipelineStage.findFirst({ where: { pipelineId: lead.pipelineId, kind: 'WON' }, orderBy: { sortOrder: 'asc' } });
    await tx.lead.update({
      where: { id },
      data: {
        clientId: client.id,
        projectId,
        ...(won ? { stageId: won.id, wonAt: new Date() } : {}),
        activities: {
          create: {
            organizationId: org.id,
            type: 'SYSTEM',
            authorId: user.id,
            content: `Converted to ${org.terms.client.one.toLowerCase()} ${client.companyName}${projectId ? ` with a new ${org.terms.project.one.toLowerCase()}` : ''}.`,
          },
        },
      },
    });
    if (won) await fireAutomation(tx, org.id, 'LEAD_STAGE_CHANGED', { leadId: id, stageId: won.id });
    await logAudit(tx, auth, request, { action: 'CONVERT', entity: 'Lead', entityId: id, summary: `Converted ${lead.name} to ${client.companyName}` });
    return { id: client.id, clientId: client.id, projectId };
  });

  return ok(result, 201);
});
