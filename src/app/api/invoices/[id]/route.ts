import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { HttpError, notFound, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { dateOnly } from '@/lib/dates';
import { InvoiceEditSchema, priceLines } from '@/lib/finance';
import { notify } from '@/lib/notify';
import { logAudit } from '@/lib/page';
import { fireAutomation } from '@/lib/wa-automation';

type Ctx = { params: Promise<{ id: string }> };

const Body = z.union([z.object({ action: z.enum(['issue', 'cancel']) }), InvoiceEditSchema.extend({ action: z.literal('edit') })]);

/**
 * PATCH /api/invoices/:id
 *   { action: 'issue' }   DRAFT → SENT (lines are frozen from here on)
 *   { action: 'cancel' }  only while nothing is paid; frees a billed milestone
 *   { action: 'edit', ... } replace dates, discount and lines of a DRAFT
 */
export const PATCH = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/finance', 'finance.manage');
  const { db, org } = auth;
  const { id } = await params;
  const input = await parseBody(request, Body);
  const inv = await db.invoice.findFirst({ where: { id }, include: { client: true } });
  if (!inv) throw notFound('Invoice');

  const updated = await db.$transaction(async (tx) => {
    if (input.action === 'issue') {
      if (inv.status !== 'DRAFT') throw new HttpError(409, 'Only a draft can be issued.');
      const u = await tx.invoice.update({ where: { id }, data: { status: 'SENT' } });
      await notify(tx, org.id, [inv.client.portalUserId], { title: `Invoice ${inv.number}`, body: 'A new invoice is ready.', link: '/portal' });
      await fireAutomation(tx, org.id, 'INVOICE_ISSUED', { invoiceId: id, clientId: inv.clientId });
      await logAudit(tx, auth, request, { action: 'ISSUE', entity: 'Invoice', entityId: id, summary: `Issued ${inv.number}` });
      return u;
    }
    if (input.action === 'cancel') {
      if (inv.amountPaid.gt(0)) throw new HttpError(409, 'Payments are recorded on this invoice; it cannot be cancelled.');
      if (inv.status === 'CANCELLED') throw new HttpError(409, 'Already cancelled.');
      const u = await tx.invoice.update({ where: { id }, data: { status: 'CANCELLED' } });
      if (inv.milestoneId) await tx.milestone.updateMany({ where: { id: inv.milestoneId, status: 'INVOICED' }, data: { status: 'APPROVED' } });
      if (inv.billingType === 'FINAL' && inv.projectId) await tx.project.updateMany({ where: { id: inv.projectId, finalInvoiceId: id }, data: { finalInvoiceId: null } });
      await logAudit(tx, auth, request, { action: 'CANCEL', entity: 'Invoice', entityId: id, summary: `Cancelled ${inv.number}` });
      return u;
    }
    if (inv.status !== 'DRAFT') throw new HttpError(409, 'An issued invoice cannot be edited. Cancel it and raise a new one.');
    const edit = input as Extract<typeof input, { action: 'edit' }>;
    const data: Prisma.InvoiceUpdateInput = {};
    if (edit.issueDate) data.issueDate = dateOnly(edit.issueDate);
    if (edit.dueDate) data.dueDate = dateOnly(edit.dueDate);
    if (edit.items) {
      const { totals, rows } = priceLines(org, inv.client.stateCode, edit.items, edit.discount ?? inv.discount.toString());
      await tx.lineItem.deleteMany({ where: { invoiceId: id } });
      Object.assign(data, {
        subtotal: totals.subtotal,
        discount: totals.discount,
        taxTotal: totals.taxTotal,
        taxBreakdown: totals.breakdown as unknown as Prisma.InputJsonValue,
        total: totals.total,
        items: { create: rows.map((r) => ({ ...r, organizationId: org.id })) },
      });
    }
    const u = await tx.invoice.update({ where: { id }, data });
    await logAudit(tx, auth, request, { action: 'UPDATE', entity: 'Invoice', entityId: id, summary: `Edited draft ${inv.number}` });
    return u;
  });
  return ok(updated);
});
