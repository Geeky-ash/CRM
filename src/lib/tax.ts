/**
 * Tax arithmetic with exact decimals, for every tax system a company can use.
 *   GST_IN, same state:      CGST + SGST (half the rate each)
 *   GST_IN, different state: IGST
 *   VAT / SALES_TAX:         one tax line per rate
 *   NONE:                    no tax
 * Discount is spread over lines in proportion to their value, before tax.
 */
import { Prisma, type TaxSystem } from '@prisma/client';

const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const r2 = (v: Prisma.Decimal) => v.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

export interface LineInput {
  quantity: Prisma.Decimal.Value;
  unitPrice: Prisma.Decimal.Value;
  taxRate: Prisma.Decimal.Value; // percent
}

export interface TaxLine {
  name: string;
  rate: string; // percent
  amount: string;
}

/** Whether a GST supply is within one state. Unknown states are treated as intra-state. */
export function isIntraState(sellerStateCode?: string | null, buyerStateCode?: string | null): boolean {
  if (!sellerStateCode || !buyerStateCode) return true;
  return sellerStateCode === buyerStateCode;
}

export function computeTotals(
  lines: LineInput[],
  opts: { system: TaxSystem; intraState?: boolean },
  discount: Prisma.Decimal.Value = 0
) {
  const amounts = lines.map((l) => r2(D(l.quantity).mul(l.unitPrice)));
  const subtotal = amounts.reduce((a, b) => a.add(b), D(0));
  const disc = Prisma.Decimal.min(r2(D(discount)), subtotal);

  // Tax per rate, rounded per line.
  const byRate = new Map<string, Prisma.Decimal>();
  if (opts.system !== 'NONE' && subtotal.gt(0)) {
    lines.forEach((line, i) => {
      const taxable = amounts[i].sub(disc.mul(amounts[i].div(subtotal)));
      const tax = r2(taxable.mul(line.taxRate).div(100));
      const key = D(line.taxRate).toString();
      if (tax.gt(0)) byRate.set(key, (byRate.get(key) ?? D(0)).add(tax));
    });
  }

  const breakdown: TaxLine[] = [];
  for (const [rate, tax] of [...byRate.entries()].sort(([a], [b]) => Number(a) - Number(b))) {
    if (opts.system === 'GST_IN' && opts.intraState !== false) {
      const half = D(rate).div(2).toString();
      const cgst = r2(tax.div(2));
      breakdown.push({ name: 'CGST', rate: half, amount: cgst.toFixed(2) });
      breakdown.push({ name: 'SGST', rate: half, amount: tax.sub(cgst).toFixed(2) });
    } else {
      const name = opts.system === 'GST_IN' ? 'IGST' : opts.system === 'VAT' ? 'VAT' : 'Sales tax';
      breakdown.push({ name, rate, amount: tax.toFixed(2) });
    }
  }

  const taxTotal = [...byRate.values()].reduce((a, b) => a.add(b), D(0));
  return { lineAmounts: amounts, subtotal, discount: disc, taxTotal, breakdown, total: subtotal.sub(disc).add(taxTotal) };
}

/** Splits an amount by percentages; the last part absorbs rounding so the parts sum exactly. */
export function splitByPercent(total: Prisma.Decimal.Value, percents: number[]): Prisma.Decimal[] {
  const t = D(total);
  const parts = percents.slice(0, -1).map((p) => r2(t.mul(p).div(100)));
  const used = parts.reduce((a, b) => a.add(b), D(0));
  return [...parts, t.sub(used)];
}
