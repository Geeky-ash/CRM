import { AutomationTrigger } from '@prisma/client';
import { z } from 'zod';
import { HttpError, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { logAudit } from '@/lib/page';
import { optionalId, requiredText } from '@/lib/validators';

const Schema = z.object({
  name: requiredText(120, 'Name'),
  trigger: z.enum(AutomationTrigger),
  templateId: z.string().uuid('Pick a template'),
  stageId: optionalId,
  delayMinutes: z.preprocess((v) => (v === '' || v === undefined ? 0 : v), z.coerce.number().int().min(0).max(43_200)),
});

/** POST /api/whatsapp/automations — "when X happens, send template Y". */
export const POST = route(async (request) => {
  const auth = await requireModuleApi('/assistant', 'assistant.manage');
  const input = await parseBody(request, Schema);
  if (!(await auth.db.whatsAppTemplate.findFirst({ where: { id: input.templateId } }))) throw new HttpError(400, 'Unknown template.');
  if (input.trigger === 'LEAD_STAGE_CHANGED' && !input.stageId) throw new HttpError(400, 'Pick the stage.', { stageId: ['Required for this trigger'] });
  if (input.stageId && !(await auth.db.pipelineStage.findFirst({ where: { id: input.stageId } }))) throw new HttpError(400, 'Unknown stage.');
  const a = await auth.db.$transaction(async (tx) => {
    const created = await tx.whatsAppAutomation.create({ data: { ...input, stageId: input.trigger === 'LEAD_STAGE_CHANGED' ? input.stageId : null, organizationId: auth.org.id } });
    await logAudit(tx, auth, request, { action: 'CREATE', entity: 'WhatsAppAutomation', entityId: created.id, summary: `Automation ${created.name}` });
    return created;
  });
  return ok(a, 201);
});
