/** Locale used for numbers and dates, from the company's country. */
export function localeFor(country = 'IN'): string {
  return `en-${country.toUpperCase()}`;
}

/** ₹1,23,456 for India, $123,456 for the US, etc. Accepts numbers, numeric strings and Prisma Decimals. */
export function formatMoney(
  value: number | string | { toString(): string } | null | undefined,
  currency = 'INR',
  country = 'IN'
): string {
  try {
    return new Intl.NumberFormat(localeFor(country), { style: 'currency', currency, maximumFractionDigits: 0 }).format(Number(value ?? 0));
  } catch {
    return `${currency} ${Number(value ?? 0).toLocaleString()}`;
  }
}
