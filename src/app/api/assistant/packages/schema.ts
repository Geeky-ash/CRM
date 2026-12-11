import { z } from 'zod';
import { optionalMoney, optionalText, requiredText } from '@/lib/validators';

export const PackageSchema = z.object({
  name: requiredText(120, 'Name'),
  description: requiredText(2000, 'Description'),
  price: optionalMoney,
  billingNote: optionalText(120),
  deliveryTime: optionalText(80),
  features: z.preprocess((v) => (typeof v === 'string' ? v.split(/\n|,/).map((s) => s.trim()).filter(Boolean) : v), z.array(z.string().max(120)).max(30).default([])),
  active: z.boolean().default(true),
});
