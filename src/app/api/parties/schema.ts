import { PartyType } from '@prisma/client';
import { z } from 'zod';
import { optionalEmail, optionalMoney, optionalText, requiredText } from '@/lib/validators';

export const PartySchema = z.object({
  name: requiredText(160, 'Name'),
  type: z.enum(PartyType),
  phone: optionalText(30),
  email: optionalEmail,
  taxId: optionalText(20),
  address: optionalText(500),
  openingBalance: optionalMoney,
});
