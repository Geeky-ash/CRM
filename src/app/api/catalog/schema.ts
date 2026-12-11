import { z } from 'zod';
import { money, optionalText, percent, requiredText } from '@/lib/validators';

export const CatalogSchema = z.object({
  name: requiredText(160, 'Name'),
  taxCode: optionalText(12),
  unit: z.string().trim().max(12).default('Nos'),
  unitPrice: money,
  taxRate: percent.default(0),
  trackStock: z.boolean().default(false),
  openingStock: z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().min(0).optional()),
});
