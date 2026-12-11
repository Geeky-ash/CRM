import { ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { ClientSchema, gstStateCode } from '@/lib/clients';
import { dateOnly } from '@/lib/dates';
import { logAudit } from '@/lib/page';

/** GET /api/clients?q= — for pickers. */
export const GET = route(async (request) => {
  const auth = await requireModuleApi('/clients');
  const q = new URL(request.url).searchParams.get('q')?.trim();
  const items = await auth.db.client.findMany({
    where: q ? { OR: [{ companyName: { contains: q, mode: 'insensitive' } }, { contactName: { contains: q, mode: 'insensitive' } }, { phone: { contains: q } }] } : {},
    orderBy: { companyName: 'asc' },
    take: 50,
    select: { id: true, companyName: true, contactName: true, email: true, phone: true },
  });
  return ok(items);
});

export const POST = route(async (request) => {
  const auth = await requireModuleApi('/clients', 'clients.manage', 'finance.manage');
  const input = await parseBody(request, ClientSchema);
  const client = await auth.db.$transaction(async (tx) => {
    const created = await tx.client.create({
      data: {
        ...input,
        organizationId: auth.org.id,
        stateCode: input.stateCode ?? gstStateCode(input.taxId),
        domainRenewalDate: input.domainRenewalDate ? dateOnly(input.domainRenewalDate) : null,
      },
    });
    await logAudit(tx, auth, request, { action: 'CREATE', entity: 'Client', entityId: created.id, summary: `Added ${created.companyName}` });
    return created;
  });
  return ok(client, 201);
});
