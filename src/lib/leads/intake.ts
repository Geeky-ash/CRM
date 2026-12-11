import type { LeadSource } from '@prisma/client';
import type { Db } from '@/lib/db';
import { audit } from '@/lib/audit';
import { leastLoadedSalesRep } from '@/lib/leads/assign';
import { defaultPipeline } from '@/lib/leads/pipeline';
import { adminIds, notify } from '@/lib/notify';
import { fireAutomation } from '@/lib/wa-automation';

export interface IntakeInput {
  name: string;
  email?: string | null;
  phone?: string | null;
  company?: string | null;
  source: LeadSource;
  requirements?: string | null;
  externalId?: string | null;
  campaignId?: string | null;
  waId?: string | null;
  note?: string;
}

const digits = (p?: string | null) => (p ?? '').replace(/\D/g, '');

/**
 * Creates a lead that arrived from outside (ad form, website chat, WhatsApp) or returns the one we
 * already have for the same external id, phone or email. New leads go to the least-loaded sales
 * person (or the admins when there is none). Uses the root client: pass the company id explicitly.
 */
export async function intakeLead(db: Db, organizationId: string, input: IntakeInput) {
  const phone = digits(input.phone);
  const existing = await db.lead.findFirst({
    where: {
      organizationId,
      OR: [
        ...(input.externalId ? [{ externalId: input.externalId }] : []),
        ...(input.waId ? [{ waId: input.waId }] : []),
        ...(phone.length >= 10 ? [{ phone: { endsWith: phone.slice(-10) } }] : []),
        ...(input.email ? [{ email: { equals: input.email, mode: 'insensitive' as const } }] : []),
      ],
    },
  });
  if (existing) {
    const patch = {
      ...(!existing.email && input.email ? { email: input.email } : {}),
      ...(!existing.phone && input.phone ? { phone: input.phone } : {}),
      ...(!existing.waId && input.waId ? { waId: input.waId } : {}),
      ...(existing.name.startsWith('Visitor') && !input.name.startsWith('Visitor') ? { name: input.name } : {}),
    };
    const lead = Object.keys(patch).length ? await db.lead.update({ where: { id: existing.id }, data: patch }) : existing;
    if (input.note) await db.leadActivity.create({ data: { organizationId, leadId: lead.id, type: 'SYSTEM', content: input.note } });
    return { lead, created: false };
  }

  const pipeline = await defaultPipeline(db, organizationId);
  const stage = pipeline.stages.find((s) => s.kind === 'OPEN') ?? pipeline.stages[0];
  const rep = await leastLoadedSalesRep(db, organizationId);
  const lead = await db.lead.create({
    data: {
      organizationId,
      pipelineId: pipeline.id,
      stageId: stage.id,
      name: input.name,
      email: input.email || null,
      phone: input.phone || null,
      company: input.company || null,
      source: input.source,
      requirements: input.requirements || null,
      externalId: input.externalId || null,
      campaignId: input.campaignId || null,
      waId: input.waId || null,
      assignedToId: rep?.id ?? null,
      activities: { create: { organizationId, type: 'SYSTEM', content: input.note ?? `Came in from ${input.source.replace(/_/g, ' ').toLowerCase()}.` } },
    },
  });
  await fireAutomation(db, organizationId, 'LEAD_CREATED', { leadId: lead.id });
  await notify(db, organizationId, rep ? [rep.id] : await adminIds(db, organizationId), {
    type: 'INFO',
    title: 'New lead',
    body: `${lead.name} (${input.source.replace(/_/g, ' ').toLowerCase()})`,
    link: `/leads/${lead.id}`,
  });
  await audit(db, { organizationId, action: 'CREATE', entity: 'Lead', entityId: lead.id, summary: `Lead ${lead.name} from ${input.source}` });
  return { lead, created: true };
}
