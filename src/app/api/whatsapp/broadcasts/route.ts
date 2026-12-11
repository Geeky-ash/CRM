import { LeadQuality, LeadSource, type Prisma } from '@prisma/client';
import { z } from 'zod';
import { HttpError, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { scheduleJob } from '@/lib/jobs';
import { logAudit } from '@/lib/page';
import { optionalId, requiredText } from '@/lib/validators';

const MAX = 5000;
const Schema = z.object({
  name: requiredText(120, 'Name'),
  templateId: z.string().uuid('Pick a template'),
  stageId: optionalId,
  source: z.preprocess((v) => (v === '' ? undefined : v), z.enum(LeadSource).optional()),
  quality: z.preprocess((v) => (v === '' ? undefined : v), z.enum(LeadQuality).optional()),
  dryRun: z.boolean().default(false),
});

/**
 * POST /api/whatsapp/broadcasts — send a template to every lead matching the filter who has a
 * number and has not opted out. Messages go out about one per second. dryRun only counts.
 */
export const POST = route(async (request) => {
  const auth = await requireModuleApi('/assistant', 'assistant.manage');
  const { db, org, user } = auth;
  const input = await parseBody(request, Schema);
  const template = await db.whatsAppTemplate.findFirst({ where: { id: input.templateId, active: true } });
  if (!template) throw new HttpError(400, 'Pick an active template.');
  const where: Prisma.LeadWhereInput = {
    whatsappOptOut: false,
    OR: [{ waId: { not: null } }, { phone: { not: null } }],
    ...(input.stageId ? { stageId: input.stageId } : {}),
    ...(input.source ? { source: input.source } : {}),
    ...(input.quality ? { quality: input.quality } : {}),
  };
  const count = await db.lead.count({ where });
  if (input.dryRun) return ok({ count });
  if (!count) throw new HttpError(400, 'No leads match this filter.');
  if (count > MAX) throw new HttpError(400, `That is ${count} leads; narrow the filter to ${MAX} or fewer.`);
  const leads = await db.lead.findMany({ where, select: { id: true }, take: MAX });
  const broadcast = await db.$transaction(async (tx) => {
    const b = await tx.whatsAppBroadcast.create({
      data: { organizationId: org.id, name: input.name, templateId: template.id, filter: { stageId: input.stageId, source: input.source, quality: input.quality } as Prisma.InputJsonObject, total: leads.length, createdById: user.id },
    });
    const start = Date.now();
    for (const [i, l] of leads.entries()) {
      await scheduleJob(tx, { organizationId: org.id, type: 'whatsapp.send', payload: { broadcastId: b.id, templateId: template.id, leadId: l.id, sentById: user.id }, runAt: new Date(start + i * 1100), dedupeKey: `wab:${b.id}:${l.id}`, maxAttempts: 2 });
    }
    await logAudit(tx, auth, request, { action: 'CREATE', entity: 'WhatsAppBroadcast', entityId: b.id, summary: `Broadcast ${b.name} to ${leads.length} leads` });
    return b;
  }, { timeout: 60_000 });
  return ok(broadcast, 201);
});
