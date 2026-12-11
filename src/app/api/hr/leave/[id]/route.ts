import { z } from 'zod';
import { forbidden, HttpError, notFound, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { notify } from '@/lib/notify';
import { logAudit } from '@/lib/page';
import { hasPermission } from '@/lib/permissions';
import { optionalText } from '@/lib/validators';

type Ctx = { params: Promise<{ id: string }> };

/** PATCH /api/hr/leave/:id — HR approves or rejects; the applicant may cancel while pending. */
export const PATCH = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/hr', 'hr.self');
  const { db, org, user } = auth;
  const { id } = await params;
  const input = await parseBody(request, z.object({ status: z.enum(['APPROVED', 'REJECTED', 'CANCELLED']), reviewComment: optionalText(500) }));
  const leave = await db.leaveRequest.findFirst({ where: { id }, include: { user: { select: { name: true } } } });
  if (!leave) throw notFound('Request');
  if (leave.status !== 'PENDING') throw new HttpError(409, 'This request was already decided.');
  if (input.status === 'CANCELLED') {
    if (leave.userId !== user.id) throw forbidden();
  } else {
    if (!hasPermission(auth.role, 'hr.manage')) throw forbidden();
    if (leave.userId === user.id) throw new HttpError(403, 'Someone else must approve your own request.');
  }
  await db.$transaction(async (tx) => {
    await tx.leaveRequest.update({
      where: { id },
      data: { status: input.status, reviewComment: input.reviewComment, ...(input.status === 'CANCELLED' ? {} : { reviewerId: user.id, reviewedAt: new Date() }) },
    });
    if (input.status !== 'CANCELLED') {
      await notify(tx, org.id, [leave.userId], { type: input.status === 'APPROVED' ? 'SUCCESS' : 'WARNING', title: `Leave ${input.status.toLowerCase()}`, body: input.reviewComment ?? `${leave.type.toLowerCase()} from ${leave.startDate.toISOString().slice(0, 10)}`, link: '/hr' });
    }
    await logAudit(tx, auth, request, { action: input.status, entity: 'LeaveRequest', entityId: id, summary: `Leave of ${leave.user.name}: ${input.status.toLowerCase()}` });
  });
  return ok({ id });
});
