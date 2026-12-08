/**
 * GST arithmetic with exact decimals. Intra-state supply: CGST + SGST (half each).
 * Inter-state: IGST. Discount is spread over lines in proportion to their value, before tax.
 */
import { Prisma } from '@prisma/client';

const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const r2 = (v: Prisma.Decimal) => v.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

export type GstModeValue = 'INTRA_STATE' | 'INTER_STATE' | 'EXEMPT';

export function gstModeFor(companyStateCode?: string | null, clientStateCode?: string | null): GstModeValue {
  if (!companyStateCode || !clientStateCode) return 'INTRA_STATE';
  return companyStateCode === clientStateCode ? 'INTRA_STATE' : 'INTER_STATE';
}

export interface LineInput {
  quantity: Prisma.Decimal.Value;
  unitPrice: Prisma.Decimal.Value;
  gstRate: Prisma.Decimal.Value; // percent
}

export function computeTotals(lines: LineInput[], mode: GstModeValue, discount: Prisma.Decimal.Value = 0) {
  const amounts = lines.map((l) => r2(D(l.quantity).mul(l.unitPrice)));
  const subtotal = amounts.reduce((a, b) => a.add(b), D(0));
  const disc = Prisma.Decimal.min(r2(D(discount)), subtotal);

  let tax = D(0);
  if (mode !== 'EXEMPT' && subtotal.gt(0)) {
    lines.forEach((line, i) => {
      const share = amounts[i].div(subtotal);
      const taxable = amounts[i].sub(disc.mul(share));
      tax = tax.add(r2(taxable.mul(line.gstRate).div(100)));
    });
  }

  const cgst = mode === 'INTRA_STATE' ? r2(tax.div(2)) : D(0);
  const sgst = mode === 'INTRA_STATE' ? tax.sub(cgst) : D(0);
  const igst = mode === 'INTER_STATE' ? tax : D(0);

  return {
    lineAmounts: amounts,
    subtotal,
    discount: disc,
    cgst,
    sgst,
    igst,
    taxTotal: tax,
    total: subtotal.sub(disc).add(tax),
  };
}

/** Splits an amount by percentages; the last part absorbs rounding so the parts sum exactly. */
export function splitByPercent(total: Prisma.Decimal.Value, percents: number[]): Prisma.Decimal[] {
  const t = D(total);
  const parts = percents.slice(0, -1).map((p) => r2(t.mul(p).div(100)));
  const used = parts.reduce((a, b) => a.add(b), D(0));
  return [...parts, t.sub(used)];
}
