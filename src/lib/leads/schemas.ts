import { LeadQuality, LeadSource } from '@prisma/client';
import { z } from 'zod';

export const SOURCE_LABELS: Record<LeadSource, string> = {
  MANUAL: 'Added by hand',
  META_ADS: 'Meta ads',
  INSTAGRAM: 'Instagram',
  WHATSAPP: 'WhatsApp',
  WEBSITE_CHAT: 'Website chat',
  WEBSITE_FORM: 'Website form',
  REFERRAL: 'Referral',
  WALK_IN: 'Walk-in',
  PHONE_CALL: 'Phone call',
  PORTAL: 'Listing portal',
  OTHER: 'Other',
};

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || undefined);

/** Money arrives as a number or numeric string; kept as a string so Prisma stores it as an exact Decimal. */
const money = z.union([z.number(), z.string()]).transform((v, ctx) => {
  const s = String(v).trim();
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(s)) {
    ctx.addIssue({ code: 'custom', message: 'Enter an amount, up to 2 decimals.' });
    return z.NEVER;
  }
  return s;
});

/** Raw custom values; checked against the company's field definitions by `validateCustomFields`. */
const customFields = z.record(z.string(), z.unknown()).optional();

export const CreateLeadSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(120),
    company: optionalText(160),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email()
      .optional()
      .or(z.literal('').transform(() => undefined)),
    phone: optionalText(30),
    source: z.enum(LeadSource).default('MANUAL'),
    requirements: optionalText(5000),
    // Preprocess rather than `.or('')`, so a bad amount reports the money message, not a generic union error.
    dealValue: z.preprocess((v) => (v === '' ? undefined : v), money.optional()),
    stageId: z.string().uuid().optional(),
    assignedToId: z.string().uuid().optional().or(z.literal('').transform(() => undefined)),
    customFields,
  })
  .refine((d) => d.email || d.phone, { message: 'Give an email or a phone number.', path: ['email'] });

export const UpdateLeadSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  company: optionalText(160),
  email: z.string().trim().toLowerCase().email().optional(),
  phone: optionalText(30),
  requirements: optionalText(5000),
  dealValue: money.optional(),
  stageId: z.string().uuid().optional(),
  lostReason: optionalText(500),
  quality: z.enum(LeadQuality).optional(),
  assignedToId: z.string().uuid().nullable().optional(),
  customFields,
  note: optionalText(5000),
});

export const ListLeadsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  stageId: z.string().uuid().optional(),
  q: z.string().trim().max(100).optional(),
});

export const ScheduleFollowUpSchema = z.object({
  dueAt: z.coerce.date().refine((d) => d.getTime() > Date.now() - 60_000, 'Pick a time in the future.'),
  notes: optionalText(2000),
});
