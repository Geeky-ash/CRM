import { PaymentMethod } from '@prisma/client';
import { z } from 'zod';
import { HttpError, notFound, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { dateOnly, localDateString } from '@/lib/dates';
import { logAudit } from '@/lib/page';
import { money, optionalDate, optionalText } from '@/lib/validators';

type Ctx = { params: Promise<{ id: string }> };

/** PATCH /api/purchases/:id — record a payment to the vendor (also written to the cashbook). */
export const PATCH = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/finance', 'finance.manage');
  const { id } = await params;
  const input = await parseBody(request, z.object({ amount: money, paidOn: optionalDate, method: z.enum(PaymentMethod).default('BANK_TRANSFER'), reference: optionalText(120) }));
  const paidOn = input.paidOn ?? localDateString(new Date(), auth.org.timezone);
  const bill = await auth.db.purchaseBill.findFirst({ where: { id }, include: { party: true } });
  if (!bill) throw notFound('Bill');
  const paid = bill.amountPaid.add(input.amount);
  if (paid.gt(bill.total)) throw new HttpError(400, 'That is more than the bill balance.', { amount: ['More than the balance'] });
  await auth.db.$transaction(async (tx) => {
    const { count } = await tx.purchaseBill.updateMany({ where: { id, amountPaid: bill.amountPaid }, data: { amountPaid: paid } });
    if (!count) throw new HttpError(409, 'The bill changed while saving. Please try again.');
    await tx.cashEntry.create({
      data: {
        organizationId: auth.org.id,
        date: dateOnly(paidOn),
        type: 'PAYMENT_OUT',
        category: 'Purchase payment',
        amount: input.amount,
        method: input.method,
        partyId: bill.partyId,
        description: `Bill ${bill.billNumber} (${bill.party.name})`,
        reference: input.reference,
        recordedById: auth.user.id,
      },
    });
    await logAudit(tx, auth, request, { action: 'PAYMENT', entity: 'PurchaseBill', entityId: id, summary: `Paid ${input.amount} on ${bill.billNumber}` });
  });
  return ok({ id });
});
