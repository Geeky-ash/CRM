/**
 * Quotations, invoices and payments. Totals are always recomputed on the server with exact
 * decimals (lib/tax), and an issued invoice is a legal document: its lines and bill-to details are
 * fixed once it leaves DRAFT; corrections are made by cancelling and re-issuing.
 */
import { BillingType, PaymentMethod, Prisma } from '@prisma/client';
import { z } from 'zod';
import { HttpError } from '@/lib/api';
import type { OrgContext } from '@/lib/auth';
import { addDays, dateOnly, localDateString } from '@/lib/dates';
import type { Db } from '@/lib/db';
import { nextDocumentNumber } from '@/lib/numbering';
import { getSetting } from '@/lib/settings';
import { computeTotals, isIntraState } from '@/lib/tax';
import { isoDate, money, optionalDate, optionalId, optionalMoney, optionalText, percent, quantity, requiredText } from '@/lib/validators';

export const LineSchema = z.object({
  description: requiredText(500, 'Description'),
  taxCode: optionalText(12),
  quantity,
  unitPrice: money,
  taxRate: percent.default(0),
  catalogItemId: optionalId,
});

const items = z.array(LineSchema).min(1, 'Add at least one line').max(100);

export const InvoiceSchema = z.object({
  clientId: z.string().uuid('Pick a client'),
  projectId: optionalId,
  milestoneId: optionalId,
  quotationId: optionalId,
  billingType: z.enum(BillingType).default('STANDARD'),
  issueDate: optionalDate,
  dueDate: optionalDate,
  discount: optionalMoney,
  issue: z.boolean().default(false),
  items,
});

export const InvoiceEditSchema = InvoiceSchema.pick({ issueDate: true, dueDate: true, discount: true, items: true }).partial();

export const QuotationSchema = z
  .object({
    clientId: optionalId,
    leadId: optionalId,
    issueDate: optionalDate,
    validUntil: optionalDate,
    discount: optionalMoney,
    notes: optionalText(2000),
    items,
  })
  .refine((d) => d.clientId || d.leadId, { message: 'Pick a client or lead', path: ['clientId'] });

export const PaymentSchema = z.object({
  amount: money,
  paidOn: isoDate,
  method: z.enum(PaymentMethod),
  reference: optionalText(120),
});

export interface LineInput {
  description: string;
  taxCode?: string;
  quantity: string;
  unitPrice: string;
  taxRate: number;
  catalogItemId?: string | null;
}

export interface InvoiceInput {
  clientId: string;
  projectId?: string | null;
  milestoneId?: string | null;
  quotationId?: string | null;
  billingType: BillingType;
  issueDate?: string;
  dueDate?: string;
  discount?: string;
  issue: boolean;
  items: LineInput[];
}

type Line = LineInput;
const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);

/** Server-side totals and line rows for a document, with GST split decided by the two states. */
export function priceLines(org: Pick<OrgContext, 'taxSystem' | 'stateCode'>, buyerState: string | null | undefined, lines: Line[], discount?: string) {
  const totals = computeTotals(lines, { system: org.taxSystem, intraState: isIntraState(org.stateCode, buyerState) }, discount ?? 0);
  const rows = lines.map((l, i) => ({
    description: l.description,
    taxCode: l.taxCode,
    quantity: D(l.quantity),
    unitPrice: D(l.unitPrice),
    taxRate: org.taxSystem === 'NONE' ? D(0) : D(l.taxRate),
    amount: totals.lineAmounts[i],
    catalogItemId: l.catalogItemId ?? null,
    sortOrder: i,
  }));
  return { totals, rows };
}

function todayIso(org: Pick<OrgContext, 'timezone'>) {
  return localDateString(new Date(), org.timezone);
}

type FinanceOrg = Pick<OrgContext, 'id' | 'country' | 'timezone' | 'docPrefix' | 'taxSystem' | 'stateCode' | 'currency'>;

export async function createInvoice(tx: Db, org: FinanceOrg, input: InvoiceInput) {
  const client = await tx.client.findFirst({ where: { id: input.clientId, organizationId: org.id } });
  if (!client) throw new HttpError(400, 'Unknown client.');

  let projectId = input.projectId ?? null;
  if (input.milestoneId) {
    const m = await tx.milestone.findFirst({ where: { id: input.milestoneId, organizationId: org.id }, include: { project: true } });
    if (!m) throw new HttpError(400, 'Unknown milestone.');
    if (m.project.clientId !== client.id) throw new HttpError(400, 'That milestone belongs to another client.');
    // Conditional update so two parallel requests cannot bill the same milestone.
    const { count } = await tx.milestone.updateMany({ where: { id: m.id, status: { notIn: ['INVOICED', 'PAID'] } }, data: { status: 'INVOICED' } });
    if (!count) throw new HttpError(409, 'This milestone has already been billed.');
    projectId = m.projectId;
  }
  if (projectId && !(await tx.project.findFirst({ where: { id: projectId, organizationId: org.id, clientId: client.id } }))) {
    throw new HttpError(400, 'That project belongs to another client.');
  }

  const { totals, rows } = priceLines(org, client.stateCode, input.items, input.discount);
  const issue = input.issueDate ?? todayIso(org);
  const terms = await getSetting(tx, org.id, 'invoice.paymentTermsDays');
  const due = input.dueDate ?? addDays(dateOnly(issue), Number(terms) || 10).toISOString().slice(0, 10);
  if (due < issue) throw new HttpError(400, 'The due date is before the issue date.', { dueDate: ['Must be on or after the issue date'] });

  const number = await nextDocumentNumber(tx, org, 'INV', dateOnly(issue));
  return tx.invoice.create({
    data: {
      organizationId: org.id,
      number,
      clientId: client.id,
      projectId,
      quotationId: input.quotationId ?? null,
      milestoneId: input.milestoneId ?? null,
      billingType: input.milestoneId ? 'MILESTONE' : input.billingType,
      issueDate: dateOnly(issue),
      dueDate: dateOnly(due),
      currency: org.currency,
      subtotal: totals.subtotal,
      discount: totals.discount,
      taxTotal: totals.taxTotal,
      taxBreakdown: totals.breakdown as unknown as Prisma.InputJsonValue,
      total: totals.total,
      status: input.issue ? 'SENT' : 'DRAFT',
      billToName: client.companyName,
      billToTaxId: client.taxId,
      billToAddress: client.billingAddress,
      items: { create: rows.map((r) => ({ ...r, organizationId: org.id })) },
    },
  });
}

/**
 * Records a payment: a numbered receipt, the invoice balance and status, the milestone (when the
 * invoice bills one) and a cashbook entry. Overpayment is refused.
 */
export async function recordPayment(tx: Db, org: FinanceOrg, invoiceId: string, input: z.infer<typeof PaymentSchema>, userId: string) {
  const inv = await tx.invoice.findFirst({ where: { id: invoiceId, organizationId: org.id }, include: { client: { select: { companyName: true } } } });
  if (!inv) throw new HttpError(404, 'Invoice not found.');
  if (inv.status === 'DRAFT') throw new HttpError(400, 'Issue the invoice before recording payments.');
  if (inv.status === 'CANCELLED') throw new HttpError(400, 'This invoice is cancelled.');
  const amount = D(input.amount);
  if (amount.lte(0)) throw new HttpError(400, 'Enter an amount above 0.', { amount: ['Must be above 0'] });
  const balance = inv.total.sub(inv.amountPaid);
  if (amount.gt(balance)) throw new HttpError(400, `That is more than the balance due (${balance.toFixed(2)}).`, { amount: ['More than the balance'] });

  const paid = inv.amountPaid.add(amount);
  // Optimistic check on amountPaid: a parallel payment makes this update match nothing.
  const { count } = await tx.invoice.updateMany({
    where: { id: inv.id, amountPaid: inv.amountPaid },
    data: { amountPaid: paid, status: paid.gte(inv.total) ? 'PAID' : 'PARTIALLY_PAID' },
  });
  if (!count) throw new HttpError(409, 'The invoice changed while saving. Please try again.');

  const receiptNo = await nextDocumentNumber(tx, org, 'RCPT', dateOnly(input.paidOn));
  const payment = await tx.payment.create({
    data: { organizationId: org.id, invoiceId: inv.id, receiptNo, amount, paidOn: dateOnly(input.paidOn), method: input.method, reference: input.reference, recordedById: userId },
  });
  if (paid.gte(inv.total) && inv.milestoneId) await tx.milestone.updateMany({ where: { id: inv.milestoneId }, data: { status: 'PAID' } });
  await tx.cashEntry.create({
    data: {
      organizationId: org.id,
      date: dateOnly(input.paidOn),
      type: 'PAYMENT_IN',
      category: 'Invoice payment',
      amount,
      method: input.method,
      description: `${receiptNo} for ${inv.number} (${inv.client.companyName})`,
      reference: input.reference,
      recordedById: userId,
    },
  });
  return payment;
}

/** Amount in words, Indian style (lakh, crore), for invoices. */
export function amountInWords(value: number, currency = 'INR'): string {
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = (n: number) => (n < 20 ? ones[n] : `${tens[Math.floor(n / 10)]}${n % 10 ? ` ${ones[n % 10]}` : ''}`);
  const three = (n: number) => `${n >= 100 ? `${ones[Math.floor(n / 100)]} Hundred${n % 100 ? ' ' : ''}` : ''}${n % 100 ? two(n % 100) : ''}`;
  const whole = Math.floor(value);
  const paise = Math.round((value - whole) * 100);
  const words = (n: number): string => {
    if (n === 0) return 'Zero';
    const parts: string[] = [];
    const crore = Math.floor(n / 10_000_000);
    const lakh = Math.floor((n % 10_000_000) / 100_000);
    const thousand = Math.floor((n % 100_000) / 1000);
    const rest = n % 1000;
    if (crore) parts.push(`${words(crore)} Crore`);
    if (lakh) parts.push(`${two(lakh)} Lakh`);
    if (thousand) parts.push(`${two(thousand)} Thousand`);
    if (rest) parts.push(three(rest));
    return parts.join(' ');
  };
  const unit = currency === 'INR' ? ['Rupees', 'Paise'] : [currency, 'cents'];
  return `${unit[0]} ${words(whole)}${paise ? ` and ${two(paise)} ${unit[1]}` : ''} Only`;
}
