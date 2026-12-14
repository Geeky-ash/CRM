import { NextResponse } from 'next/server';
import { z } from 'zod';
import { clientIp } from '@/lib/api';
import { db } from '@/lib/db';
import { intakeLead } from '@/lib/leads/intake';
import { isModuleEnabled } from '@/lib/modules';
import { rateLimit } from '@/lib/rate-limit';

type Ctx = { params: Promise<{ slug: string }> };

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };

const Schema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(120),
    email: z.string().trim().toLowerCase().email('Enter a valid email').max(200).optional().or(z.literal('').transform(() => undefined)),
    phone: z.string().trim().max(30).optional().transform((v) => v || undefined),
    company: z.string().trim().max(160).optional().transform((v) => v || undefined),
    message: z.string().trim().max(4000).optional().transform((v) => v || undefined),
    utm_source: z.string().trim().max(100).optional(),
    utm_campaign: z.string().trim().max(100).optional(),
    page: z.string().trim().max(500).optional(),
    website: z.string().optional(), // honeypot: people never see or fill it
    redirect: z.string().optional(),
  })
  .refine((v) => v.email || (v.phone && v.phone.replace(/\D/g, '').length >= 7), { message: 'Leave an email or a phone number', path: ['email'] });

const safeRedirect = (u?: string) => (u && /^https?:\/\/[^\s]+$/i.test(u) ? u : null);

function reply(isForm: boolean, status: number, data: Record<string, unknown>, redirect?: string | null) {
  if (isForm) {
    if (status < 300 && redirect) return NextResponse.redirect(redirect, 303);
    const text = status < 300 ? 'Thank you! We received your details and will be in touch soon.' : String(data.error ?? 'Something went wrong.');
    return new NextResponse(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Thank you</title><body style="font-family:system-ui;display:grid;place-items:center;min-height:90vh;color:#1e293b"><p style="max-width:28rem;text-align:center;font-size:17px">${text.replace(/</g, '&lt;')}</p></body>`, {
      status,
      headers: { 'Content-Type': 'text/html; charset=utf-8', ...CORS },
    });
  }
  return NextResponse.json(status < 300 ? { ok: true, data } : { ok: false, ...data }, { status, headers: CORS });
}

export const OPTIONS = () => new NextResponse(null, { status: 204, headers: CORS });

/**
 * POST /api/public/leads/:slug — the company's own website form. Accepts JSON (fetch) or a plain
 * HTML form post. Creates a "Website form" lead, or adds to the existing one with the same phone
 * or email, assigns it and notifies the team.
 */
export async function POST(request: Request, { params }: Ctx) {
  const { slug } = await params;
  const isForm = !(request.headers.get('content-type') ?? '').includes('application/json');
  const ip = clientIp(request) ?? 'unknown';
  if (!(await rateLimit(`webform:${ip}`, 10, 10 * 60_000))) return reply(isForm, 429, { error: 'Too many submissions. Please try again later.' });

  let raw: Record<string, unknown>;
  try {
    raw = isForm ? Object.fromEntries((await request.formData()).entries()) : await request.json();
  } catch {
    return reply(isForm, 400, { error: 'Could not read the form.' });
  }
  const parsed = Schema.safeParse(raw);
  if (!parsed.success) return reply(isForm, 400, { error: parsed.error.issues[0]?.message ?? 'Check the form.', fieldErrors: z.flattenError(parsed.error).fieldErrors });
  const input = parsed.data;
  const redirect = safeRedirect(input.redirect);
  if (input.website) return reply(isForm, 200, { received: true }, redirect); // bot: pretend success

  const org = await db.organization.findUnique({ where: { slug }, select: { id: true, status: true, plan: true, enabledModules: true } });
  if (!org || org.status !== 'ACTIVE' || !isModuleEnabled(org, 'leads')) return reply(isForm, 404, { error: 'This form is not available.' });

  const campaign = input.utm_campaign ? await db.adCampaign.findFirst({ where: { organizationId: org.id, name: { equals: input.utm_campaign, mode: 'insensitive' } }, select: { id: true } }) : null;
  await intakeLead(db, org.id, {
    name: input.name,
    email: input.email,
    phone: input.phone,
    company: input.company,
    source: 'WEBSITE_FORM',
    requirements: input.message,
    campaignId: campaign?.id,
    note: ['Website form', input.page && `on ${input.page}`, input.utm_source && `(utm_source: ${input.utm_source})`].filter(Boolean).join(' '),
  });
  return reply(isForm, 200, { received: true }, redirect);
}
