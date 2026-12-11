import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { HttpError, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { dateOnly } from '@/lib/dates';
import { LineSchema } from '@/lib/finance';
import { logAudit } from '@/lib/page';
import { computeTotals, isIntraState } from '@/lib/tax';
import { isoDate, optionalText, requiredText } from '@/lib/validators';

const Schema = z.object({
  partyId: z.string().uuid('Pick a vendor'),
  billNumber: requiredText(60, 'Bill number'),
  billDate: isoDate,
  notes: optionalText(1000),
  items: z.array(LineSchema).min(1).max(100),
});

/** POST /api/purchases — a vendor bill; stock-tracked items count it as stock in. */
export const POST = route(async (request) => {
  const auth = await requireModuleApi('/finance', 'finance.manage');
  const { db, org } = auth;
  const input = await parseBody(request, Schema);
  const party = await db.party.findFirst({ where: { id: input.partyId } });
  if (!party) throw new HttpError(400, 'Unknown vendor.');
  const vendorState = party.taxId && /^\d{2}/.test(party.taxId) ? party.taxId.slice(0, 2) : null;
  const totals = computeTotals(input.items, { system: org.taxSystem, intraState: isIntraState(org.stateCode, vendorState) });
  const bill = await db.$transaction(async (tx) => {
    const b = await tx.purchaseBill.create({
      data: {
        organizationId: org.id,
        partyId: party.id,
        billNumber: input.billNumber,
        billDate: dateOnly(input.billDate),
        subtotal: totals.subtotal,
        taxTotal: totals.taxTotal,
        taxBreakdown: totals.breakdown as unknown as Prisma.InputJsonValue,
        total: totals.total,
        notes: input.notes,
        items: {
          create: input.items.map((l, i) => ({
            organizationId: org.id,
            description: l.description,
            catalogItemId: l.catalogItemId ?? null,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            taxRate: l.taxRate,
            amount: totals.lineAmounts[i],
          })),
        },
      },
    });
    await logAudit(tx, auth, request, { action: 'CREATE', entity: 'PurchaseBill', entityId: b.id, summary: `Bill ${b.billNumber} from ${party.name}` });
    return b;
  });
  return ok(bill, 201);
});
