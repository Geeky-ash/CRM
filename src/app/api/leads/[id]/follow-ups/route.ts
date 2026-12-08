import { notFound, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { scheduleJob } from '@/lib/jobs';
import { leadScopeFor } from '@/lib/leads/access';
import { ScheduleFollowUpSchema } from '@/lib/leads/schemas';
import { getSetting } from '@/lib/settings';

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/leads/:id/follow-ups — schedules a follow-up and a reminder job for the assignee.
 * This is the reference example of using the job queue for reminders.
 */
export const POST = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/leads', 'leads.edit');
  const { db, org, user } = auth;
  const { id } = await params;
  const input = await parseBody(request, ScheduleFollowUpSchema);

  const lead = await db.lead.findFirst({ where: { id, ...leadScopeFor(auth) } });
  if (!lead) throw notFound(org.terms.lead.one);

  const followUp = await db.$transaction(async (tx) => {
    const created = await tx.followUp.create({
      data: { organizationId: org.id, leadId: id, assignedToId: lead.assignedToId ?? user.id, dueAt: input.dueAt, notes: input.notes },
    });
    const minutesBefore = await getSetting(tx, org.id, 'followup.remindBeforeMinutes');
    await scheduleJob(tx, {
      organizationId: org.id,
      type: 'followup.reminder',
      payload: { followUpId: created.id },
      runAt: new Date(Math.max(Date.now(), input.dueAt.getTime() - minutesBefore * 60_000)),
      dedupeKey: `followup:${created.id}`,
    });
    await tx.leadActivity.create({
      data: { organizationId: org.id, leadId: id, type: 'SYSTEM', authorId: user.id, content: `Follow-up scheduled for ${input.dueAt.toISOString()}` },
    });
    return created;
  });

  return ok(followUp, 201);
});
