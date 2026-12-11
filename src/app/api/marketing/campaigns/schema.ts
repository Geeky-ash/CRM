import { z } from 'zod';
import { optionalId, optionalMoney, requiredText } from '@/lib/validators';

const count = z.preprocess((v) => (v === '' || v === undefined ? 0 : v), z.coerce.number().int().min(0));
export const CampaignSchema = z.object({
  name: requiredText(160, 'Name'),
  metaAccountId: optionalId,
  status: z.enum(['ACTIVE', 'PAUSED', 'ARCHIVED']).default('ACTIVE'),
  spend: optionalMoney,
  dailyBudget: optionalMoney,
  impressions: count,
  clicks: count,
});
