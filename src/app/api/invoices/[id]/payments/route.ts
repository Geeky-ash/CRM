import { ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { PaymentSchema, recordPayment } from '@/lib/finance';
import { logAudit } from '@/lib/page';
import { fireAutomation } from '@/lib/wa-automation';

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/finance', 'finance.manage');
  const { id } = await params;
  const input = await parseBody(request, PaymentSchema);
  const payment = await auth.db.$transaction(async (tx) => {
    const p = await recordPayment(tx, auth.org, id, input, auth.user.id);
    await fireAutomation(tx, auth.org.id, 'PAYMENT_RECEIVED', { paymentId: p.id, invoiceId: id });
    await logAudit(tx, auth, request, { action: 'PAYMENT', entity: 'Invoice', entityId: id, summary: `Receipt ${p.receiptNo}: ${p.amount.toFixed(2)}` });
    return p;
  });
  return ok(payment, 201);
});
