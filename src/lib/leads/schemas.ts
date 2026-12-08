import { z } from 'zod';

export const LEAD_STAGES = ['NEW', 'CONTACTED', 'FOLLOW_UP', 'REQUIREMENTS', 'QUOTATION_SENT', 'NEGOTIATION', 'WON', 'LOST'] as const;
export const LEAD_SOURCES = ['MANUAL', 'META_ADS', 'INSTAGRAM', 'WHATSAPP', 'WEBSITE_CHAT', 'WEBSITE_FORM', 'REFERRAL', 'OTHER'] as const;
export const LEAD_QUALITIES = ['UNRATED', 'HOT', 'WARM', 'COLD', 'JUNK'] as const;

export const STAGE_LABELS: Record<(typeof LEAD_STAGES)[number], string> = {
  NEW: 'New',
  CONTACTED: 'Contacted',
  FOLLOW_UP: 'Follow-up',
  REQUIREMENTS: 'Requirements',
  QUOTATION_SENT: 'Quotation sent',
  NEGOTIATION: 'Negotiation',
  WON: 'Won',
  LOST: 'Lost',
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
    ctx.addIssue({ code: 'custom', message: 'Enter an amount in rupees, up to 2 decimals.' });
    return z.NEVER;
  }
  return s;
});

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
    source: z.enum(LEAD_SOURCES).default('MANUAL'),
    requirements: optionalText(5000),
    dealValue: money.optional(),
    assignedToId: z.string().uuid().optional(),
  })
  .refine((d) => d.email || d.phone, { message: 'Give an email or a phone number.', path: ['email'] });

export const UpdateLeadSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  company: optionalText(160),
  email: z.string().trim().toLowerCase().email().optional(),
  phone: optionalText(30),
  requirements: optionalText(5000),
  dealValue: money.optional(),
  stage: z.enum(LEAD_STAGES).optional(),
  lostReason: optionalText(500),
  quality: z.enum(LEAD_QUALITIES).optional(),
  assignedToId: z.string().uuid().nullable().optional(),
  note: optionalText(5000),
});

export const ListLeadsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  stage: z.enum(LEAD_STAGES).optional(),
  q: z.string().trim().max(100).optional(),
});

export const ScheduleFollowUpSchema = z.object({
  dueAt: z.coerce.date().refine((d) => d.getTime() > Date.now() - 60_000, 'Pick a time in the future.'),
  notes: optionalText(2000),
});
