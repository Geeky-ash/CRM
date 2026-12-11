import { CashEntryType, PaymentMethod } from '@prisma/client';
import { z } from 'zod';
import { ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { dateOnly } from '@/lib/dates';
import { logAudit } from '@/lib/page';
import { isoDate, money, optionalId, optionalText, requiredText } from '@/lib/validators';

const Schema = z.object({
  date: isoDate,
  type: z.enum(CashEntryType),
  category: requiredText(60, 'Category'),
  amount: money,
  method: z.enum(PaymentMethod).default('UPI'),
  partyId: optionalId,
  description: requiredText(300, 'Description'),
  reference: optionalText(120),
});

/** POST /api/cash — a cashbook entry (income, expense, money in or out). */
export const POST = route(async (request) => {
  const auth = await requireModuleApi('/finance', 'finance.manage');
  const input = await parseBody(request, Schema);
  const entry = await auth.db.$transaction(async (tx) => {
    const e = await tx.cashEntry.create({ data: { ...input, partyId: input.partyId ?? null, date: dateOnly(input.date), recordedById: auth.user.id, organizationId: auth.org.id } });
    await logAudit(tx, auth, request, { action: 'CREATE', entity: 'CashEntry', entityId: e.id, summary: `${e.type} ${e.amount.toFixed(2)}: ${e.description}` });
    return e;
  });
  return ok(entry, 201);
});
