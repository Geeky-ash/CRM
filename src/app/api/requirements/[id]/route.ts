import { z } from 'zod';
import { forbidden, HttpError, notFound, ok, parseBody, route } from '@/lib/api';
import { requireAuth } from '@/lib/auth';
import { notify } from '@/lib/notify';
import { logAudit } from '@/lib/page';
import { hasPermission } from '@/lib/permissions';

type Ctx = { params: Promise<{ id: string }> };

/** PATCH /api/requirements/:id — approve or reject. The client approves staff's forms and vice versa. */
export const PATCH = route<Ctx>(async (request, { params }) => {
  const auth = await requireAuth();
  const { id } = await params;
  const { status } = await parseBody(request, z.object({ status: z.enum(['APPROVED', 'REJECTED']) }));
  const form = await auth.db.requirementForm.findFirst({ where: { id }, include: { client: true } });
  if (!form) throw notFound('Requirement form');
  const isPortal = auth.role === 'CLIENT';
  if (isPortal ? form.client.portalUserId !== auth.user.id : !hasPermission(auth.role, 'clients.manage')) throw forbidden();
  if (form.status !== 'PENDING') throw new HttpError(409, 'This form was already reviewed.');
  await auth.db.$transaction(async (tx) => {
    await tx.requirementForm.update({ where: { id }, data: { status, approvedAt: status === 'APPROVED' ? new Date() : null } });
    const word = status === 'APPROVED' ? 'approved' : 'rejected';
    if (isPortal) {
      await notify(tx, auth.org.id, [form.client.accountManagerId], { type: status === 'APPROVED' ? 'SUCCESS' : 'WARNING', title: `${form.client.companyName} ${word} the requirements`, body: `Revision ${form.revision}`, link: `/clients/${form.clientId}` });
    } else {
      await notify(tx, auth.org.id, [form.client.portalUserId], { title: `Your requirements were ${word}`, body: `Revision ${form.revision}`, link: '/portal?tab=requirements' });
    }
    await logAudit(tx, auth, request, { action: status, entity: 'RequirementForm', entityId: id, summary: `Requirements ${status.toLowerCase()} for ${form.client.companyName}` });
  });
  return ok({ id });
});
