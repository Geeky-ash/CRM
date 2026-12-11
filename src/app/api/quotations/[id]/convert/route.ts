import { HttpError, notFound, ok, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { createInvoice } from '@/lib/finance';
import { logAudit } from '@/lib/page';

type Ctx = { params: Promise<{ id: string }> };

/** POST /api/quotations/:id/convert — a draft invoice with the quotation's lines; once only. */
export const POST = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/finance', 'finance.manage');
  const { db, org } = auth;
  const { id } = await params;
  const q = await db.quotation.findFirst({ where: { id }, include: { items: { orderBy: { sortOrder: 'asc' } }, lead: { select: { clientId: true } } } });
  if (!q) throw notFound('Quotation');
  if (q.status === 'CONVERTED') throw new HttpError(409, 'Already converted to an invoice.');
  const clientId = q.clientId ?? q.lead?.clientId;
  if (!clientId) throw new HttpError(400, 'Convert the lead to a client first, then raise the invoice.');

  const invoice = await db.$transaction(async (tx) => {
    const { count } = await tx.quotation.updateMany({ where: { id, status: { not: 'CONVERTED' } }, data: { status: 'CONVERTED', clientId } });
    if (!count) throw new HttpError(409, 'Already converted to an invoice.');
    const inv = await createInvoice(tx, org, {
      clientId,
      quotationId: id,
      billingType: 'STANDARD',
      discount: q.discount.toString(),
      issue: false,
      items: q.items.map((i) => ({ description: i.description, taxCode: i.taxCode ?? undefined, quantity: i.quantity.toString(), unitPrice: i.unitPrice.toString(), taxRate: Number(i.taxRate), catalogItemId: i.catalogItemId })),
    });
    await logAudit(tx, auth, request, { action: 'CONVERT', entity: 'Quotation', entityId: id, summary: `${q.number} → ${inv.number}` });
    return inv;
  });
  return ok(invoice, 201);
});
