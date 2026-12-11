import { HttpError, notFound, ok, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { createInvoice } from '@/lib/finance';
import { logAudit } from '@/lib/page';
import { getSetting } from '@/lib/settings';

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/projects/:id/final-invoice — bills what is left of a completed project's value
 * (value less everything already invoiced). Guarded by Project.finalInvoiceId, so it runs once.
 */
export const POST = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/finance', 'finance.manage');
  const { db, org } = auth;
  const { id } = await params;
  const project = await db.project.findFirst({ where: { id }, include: { invoices: { where: { status: { not: 'CANCELLED' } }, select: { subtotal: true, discount: true } } } });
  if (!project) throw notFound(org.terms.project.one);
  if (project.status !== 'COMPLETED') throw new HttpError(400, `Mark the ${org.terms.project.one.toLowerCase()} completed first.`);
  if (project.finalInvoiceId) throw new HttpError(409, 'The final invoice was already raised.');
  // Compare pre-tax amounts: the project value is a pre-tax figure.
  const billed = project.invoices.reduce((a, i) => a.add(i.subtotal.sub(i.discount)), project.budget.mul(0));
  const remaining = project.budget.sub(billed);
  if (remaining.lte(0)) throw new HttpError(400, 'Nothing is left to bill on this project.');
  const rate = await getSetting(db, org.id, 'invoice.defaultGstRate');

  const invoice = await db.$transaction(async (tx) => {
    const inv = await createInvoice(tx, org, {
      clientId: project.clientId,
      projectId: id,
      billingType: 'FINAL',
      issue: false,
      items: [{ description: `${project.title}: final balance`, quantity: '1', unitPrice: remaining.toFixed(2), taxRate: Number(rate) }],
    });
    const { count } = await tx.project.updateMany({ where: { id, finalInvoiceId: null }, data: { finalInvoiceId: inv.id } });
    if (!count) throw new HttpError(409, 'The final invoice was already raised.');
    await logAudit(tx, auth, request, { action: 'CREATE', entity: 'Invoice', entityId: inv.id, summary: `Final invoice ${inv.number} for ${project.title}` });
    return inv;
  });
  return ok(invoice, 201);
});
