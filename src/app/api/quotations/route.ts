import { Prisma } from '@prisma/client';
import { HttpError, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { addDays, dateOnly, localDateString } from '@/lib/dates';
import { priceLines, QuotationSchema } from '@/lib/finance';
import { nextDocumentNumber } from '@/lib/numbering';
import { logAudit } from '@/lib/page';

export const POST = route(async (request) => {
  const auth = await requireModuleApi('/finance', 'finance.manage');
  const { db, org } = auth;
  const input = await parseBody(request, QuotationSchema);
  const client = input.clientId ? await db.client.findFirst({ where: { id: input.clientId } }) : null;
  const lead = input.leadId ? await db.lead.findFirst({ where: { id: input.leadId } }) : null;
  if (input.clientId && !client) throw new HttpError(400, 'Unknown client.');
  if (input.leadId && !lead) throw new HttpError(400, 'Unknown lead.');

  const issue = input.issueDate ?? localDateString(new Date(), org.timezone);
  const valid = input.validUntil ?? addDays(dateOnly(issue), 15).toISOString().slice(0, 10);
  const { totals, rows } = priceLines(org, client?.stateCode, input.items, input.discount);

  const q = await db.$transaction(async (tx) => {
    const created = await tx.quotation.create({
      data: {
        organizationId: org.id,
        number: await nextDocumentNumber(tx, org, 'QT', dateOnly(issue)),
        clientId: client?.id ?? lead?.clientId ?? null,
        leadId: lead?.id ?? null,
        issueDate: dateOnly(issue),
        validUntil: dateOnly(valid),
        currency: org.currency,
        subtotal: totals.subtotal,
        discount: totals.discount,
        taxTotal: totals.taxTotal,
        taxBreakdown: totals.breakdown as unknown as Prisma.InputJsonValue,
        total: totals.total,
        notes: input.notes,
        items: { create: rows.map((r) => ({ ...r, organizationId: org.id })) },
      },
    });
    if (lead) {
      await tx.leadActivity.create({ data: { organizationId: org.id, leadId: lead.id, type: 'SYSTEM', authorId: auth.user.id, content: `Quotation ${created.number} created.` } });
    }
    await logAudit(tx, auth, request, { action: 'CREATE', entity: 'Quotation', entityId: created.id, summary: `Quotation ${created.number}` });
    return created;
  });
  return ok(q, 201);
});
