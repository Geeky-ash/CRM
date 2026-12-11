import { notFound, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { ClientUpdateSchema, gstStateCode } from '@/lib/clients';
import { dateOnly } from '@/lib/dates';
import { logAudit } from '@/lib/page';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/clients', 'clients.manage', 'finance.manage');
  const { id } = await params;
  const input = await parseBody(request, ClientUpdateSchema);
  const existing = await auth.db.client.findFirst({ where: { id } });
  if (!existing) throw notFound(auth.org.terms.client.one);
  const { domainRenewalDate, ...rest } = input;
  const updated = await auth.db.$transaction(async (tx) => {
    const c = await tx.client.update({
      where: { id },
      data: {
        ...rest,
        ...(input.taxId && !input.stateCode ? { stateCode: gstStateCode(input.taxId) } : {}),
        ...(domainRenewalDate !== undefined ? { domainRenewalDate: domainRenewalDate ? dateOnly(domainRenewalDate) : null } : {}),
      },
    });
    await logAudit(tx, auth, request, { action: 'UPDATE', entity: 'Client', entityId: id, summary: `Updated ${c.companyName}` });
    return c;
  });
  return ok(updated);
});

export const DELETE = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/clients', 'clients.manage');
  const { id } = await params;
  const client = await auth.db.client.findFirst({ where: { id }, include: { _count: { select: { projects: true, invoices: true } } } });
  if (!client) throw notFound(auth.org.terms.client.one);
  if (client._count.projects || client._count.invoices) {
    const { HttpError } = await import('@/lib/api');
    throw new HttpError(409, `This ${auth.org.terms.client.one.toLowerCase()} has ${auth.org.terms.project.many.toLowerCase()} or invoices and cannot be deleted.`);
  }
  await auth.db.$transaction(async (tx) => {
    await tx.client.delete({ where: { id } });
    await logAudit(tx, auth, request, { action: 'DELETE', entity: 'Client', entityId: id, summary: `Deleted ${client.companyName}` });
  });
  return ok({ id });
});
