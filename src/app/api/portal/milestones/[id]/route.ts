import { z } from 'zod';
import { HttpError, notFound, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { adminIds, notify } from '@/lib/notify';
import { logAudit } from '@/lib/page';
import { requirePortalClientApi } from '@/lib/portal';
import { optionalText } from '@/lib/validators';

type Ctx = { params: Promise<{ id: string }> };

const Body = z.object({ action: z.enum(['approve', 'changes']), note: optionalText(2000) });

/**
 * PATCH /api/portal/milestones/:id — the client signs off a delivered milestone, or sends it back
 * with what to change. Either way the project manager (or the admins) hear about it at once.
 */
export const PATCH = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/portal', 'portal.use');
  const client = await requirePortalClientApi(auth);
  const { db, org } = auth;
  const { id } = await params;
  const { action, note } = await parseBody(request, Body);
  if (action === 'changes' && !note) throw new HttpError(400, 'Say what should change.', { note: ['Required'] });
  const m = await db.milestone.findFirst({ where: { id, project: { clientId: client.id } }, include: { project: { select: { id: true, title: true, managerId: true } } } });
  if (!m) throw notFound('Milestone');
  if (m.status !== 'DELIVERED') throw new HttpError(409, 'Only a delivered milestone can be reviewed.');

  await db.$transaction(async (tx) => {
    const moved = await tx.milestone.updateMany({
      where: { id, status: 'DELIVERED' },
      data: action === 'approve' ? { status: 'APPROVED', approvedAt: new Date() } : { status: 'IN_PROGRESS' },
    });
    if (!moved.count) throw new HttpError(409, 'This milestone was just reviewed.');
    const to = m.project.managerId ? [m.project.managerId] : await adminIds(tx, org.id);
    await notify(tx, org.id, to, {
      type: action === 'approve' ? 'SUCCESS' : 'WARNING',
      title: action === 'approve' ? `${client.companyName} approved ${m.title}` : `${client.companyName} asked for changes`,
      body: action === 'approve' ? m.project.title : `${m.title}: ${note}`,
      link: `/projects/${m.project.id}`,
    });
    await logAudit(tx, auth, request, {
      action: action === 'approve' ? 'APPROVED' : 'CHANGES_REQUESTED',
      entity: 'Milestone',
      entityId: id,
      summary: `${client.companyName}: ${m.title} ${action === 'approve' ? 'approved' : `sent back: ${note}`}`,
    });
  });
  return ok({ id });
});
