import { ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { createInvoice, InvoiceSchema } from '@/lib/finance';
import { notify } from '@/lib/notify';
import { logAudit } from '@/lib/page';
import { fireAutomation } from '@/lib/wa-automation';

export const POST = route(async (request) => {
  const auth = await requireModuleApi('/finance', 'finance.manage');
  const input = await parseBody(request, InvoiceSchema);
  const invoice = await auth.db.$transaction(async (tx) => {
    const inv = await createInvoice(tx, auth.org, input);
    if (inv.status === 'SENT') {
      const client = await tx.client.findFirst({ where: { id: inv.clientId }, select: { portalUserId: true } });
      await notify(tx, auth.org.id, [client?.portalUserId], { title: `Invoice ${inv.number}`, body: 'A new invoice is ready.', link: '/portal' });
      await fireAutomation(tx, auth.org.id, 'INVOICE_ISSUED', { invoiceId: inv.id, clientId: inv.clientId });
    }
    await logAudit(tx, auth, request, { action: 'CREATE', entity: 'Invoice', entityId: inv.id, summary: `Invoice ${inv.number} for ${inv.billToName}` });
    return inv;
  });
  return ok(invoice, 201);
});
