import { z } from 'zod';
import { notFound, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { leadScopeFor } from '@/lib/leads/access';

type Ctx = { params: Promise<{ leadId: string }> };

/** PATCH /api/whatsapp/:leadId { aiPaused } — hand a conversation to a person, or back to the assistant. */
export const PATCH = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/assistant', 'whatsapp.use');
  const { leadId } = await params;
  const { aiPaused } = await parseBody(request, z.object({ aiPaused: z.boolean() }));
  const lead = await auth.db.lead.findFirst({ where: { id: leadId, ...leadScopeFor(auth) } });
  if (!lead) throw notFound();
  await auth.db.lead.update({ where: { id: leadId }, data: { whatsappAiPaused: aiPaused } });
  return ok({ id: leadId, aiPaused });
});
