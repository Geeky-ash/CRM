import { z } from 'zod';
import { optionalDate, optionalEmail, optionalId, optionalText, requiredText } from '@/lib/validators';

export const ClientSchema = z.object({
  companyName: requiredText(160, 'Name'),
  contactName: requiredText(120, 'Contact name'),
  email: optionalEmail,
  phone: optionalText(30),
  taxId: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim().toUpperCase() || undefined : v),
    z
      .string()
      .max(20)
      .regex(/^[0-9A-Z]{8,20}$/, 'Use letters and digits only (GSTIN is 15 characters)')
      .optional()
  ),
  stateCode: optionalText(4),
  billingAddress: optionalText(500),
  industry: optionalText(80),
  accountManagerId: optionalId,
  domainName: optionalText(120),
  domainRenewalDate: optionalDate,
  notes: optionalText(5000),
});

export const ClientUpdateSchema = ClientSchema.partial();

/** First two digits of an Indian GSTIN are the state code. */
export const gstStateCode = (taxId?: string | null) => (taxId && /^\d{2}/.test(taxId) ? taxId.slice(0, 2) : undefined);
