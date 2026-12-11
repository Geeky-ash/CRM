import { z } from 'zod';
import { notFound, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { cancelJob } from '@/lib/jobs';
import { leadScopeFor } from '@/lib/leads/access';

type Ctx = { params: Promise<{ id: string }> };

/** PATCH /api/follow-ups/:id — mark done or cancelled; its reminder is cancelled too. */
export const PATCH = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/leads', 'leads.edit');
  const { db, org, user } = auth;
  const { id } = await params;
  const { status } = await parseBody(request, z.object({ status: z.enum(['DONE', 'CANCELLED']) }));
  const followUp = await db.followUp.findFirst({ where: { id, lead: leadScopeFor(auth) } });
  if (!followUp) throw notFound('Follow-up');
  await db.$transaction(async (tx) => {
    await tx.followUp.update({ where: { id }, data: { status, completedAt: status === 'DONE' ? new Date() : null } });
    await cancelJob(tx, `followup:${id}`);
    await tx.leadActivity.create({
      data: { organizationId: org.id, leadId: followUp.leadId, type: 'SYSTEM', authorId: user.id, content: `Follow-up ${status === 'DONE' ? 'done' : 'cancelled'}.` },
    });
  });
  return ok({ id });
});
