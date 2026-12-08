const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

/** ₹1,23,456 — accepts numbers, numeric strings and Prisma Decimals. */
export function formatInr(value: number | string | { toString(): string } | null | undefined): string {
  return inr.format(Number(value ?? 0));
}
