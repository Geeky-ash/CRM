/** Shared Zod pieces for API input. Money stays a string so Prisma stores an exact Decimal. */
import { z } from 'zod';

export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => v || undefined);

export const requiredText = (max: number, label = 'This') => z.string().trim().min(1, `${label} is required`).max(max);

const MONEY_RE = /^-?\d{1,12}(\.\d{1,2})?$/;

export const money = z.union([z.number(), z.string()]).transform((v, ctx) => {
  const s = String(v).trim().replace(/,/g, '');
  if (!MONEY_RE.test(s) || s.startsWith('-')) {
    ctx.addIssue({ code: 'custom', message: 'Enter an amount, up to 2 decimals.' });
    return z.NEVER;
  }
  return s;
});

/** Money that may be left blank. */
export const optionalMoney = z.preprocess((v) => (v === '' || v === null ? undefined : v), money.optional());

export const quantity = z.union([z.number(), z.string()]).transform((v, ctx) => {
  const s = String(v).trim();
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(s) || Number(s) <= 0) {
    ctx.addIssue({ code: 'custom', message: 'Enter a quantity above 0.' });
    return z.NEVER;
  }
  return s;
});

export const percent = z.coerce.number().min(0, 'Use 0 to 100').max(100, 'Use 0 to 100');

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date');
export const optionalDate = z.preprocess((v) => (v === '' || v === null ? undefined : v), isoDate.optional());

export const optionalId = z.preprocess((v) => (v === '' ? undefined : v), z.string().uuid().optional().nullable());

export const optionalEmail = z.preprocess(
  (v) => (typeof v === 'string' ? v.trim().toLowerCase() || undefined : v),
  z.string().email('Enter a valid email').optional()
);

export const tags = z
  .union([z.array(z.string()), z.string()])
  .optional()
  .transform((v) =>
    (Array.isArray(v) ? v : (v ?? '').split(','))
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 30)
  );

export const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  q: z.string().trim().max(100).optional(),
});
