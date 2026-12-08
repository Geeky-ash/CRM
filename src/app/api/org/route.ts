import { TaxSystem } from '@prisma/client';
import { z } from 'zod';
import { clientIp, HttpError, ok, parseBody, route } from '@/lib/api';
import { audit } from '@/lib/audit';
import { requireAuth, requirePermission } from '@/lib/auth';
import { db as rootDb } from '@/lib/db';
import { ALWAYS_ON, MODULE_KEYS } from '@/lib/module-keys';
import { planIncludes } from '@/lib/plans';

const term = z.object({ one: z.string().trim().min(1).max(40), many: z.string().trim().min(1).max(40) });

const Body = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().nullable().optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  website: z.string().trim().url().nullable().optional(),
  address: z.string().trim().max(500).nullable().optional(),
  country: z.string().trim().length(2).toUpperCase().optional(),
  currency: z.string().trim().length(3).toUpperCase().optional(),
  timezone: z
    .string()
    .refine((tz) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    }, 'Unknown time zone')
    .optional(),
  taxSystem: z.enum(TaxSystem).optional(),
  taxId: z.string().trim().max(30).nullable().optional(),
  stateCode: z.string().trim().regex(/^\d{2}$/, 'Two-digit state code').nullable().optional(),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  logoUrl: z.string().trim().url().nullable().optional(),
  docPrefix: z.string().trim().max(10).regex(/^[A-Za-z0-9-]*$/).optional(),
  terminology: z.object({ lead: term, client: term, project: term, task: term }).optional(),
  enabledModules: z.array(z.enum(MODULE_KEYS)).optional(),
});

export const GET = route(async () => {
  const { org } = await requireAuth();
  const full = await rootDb.organization.findUniqueOrThrow({ where: { id: org.id } });
  return ok(full);
});

/** Company profile, locale, tax, branding, terminology and module switches. Admins only. */
export const PATCH = route(async (request) => {
  const auth = await requirePermission('settings.manage');
  const input = await parseBody(request, Body);

  if (input.enabledModules) {
    const notInPlan = input.enabledModules.filter((m) => !planIncludes(auth.org.plan, m));
    if (notInPlan.length) throw new HttpError(402, `Your plan does not include: ${notInPlan.join(', ')}. Upgrade to use them.`);
    input.enabledModules = [...new Set([...input.enabledModules, ...ALWAYS_ON])];
  }

  // Organization is the tenant root (no organizationId column): update it by id on the root client.
  const updated = await rootDb.organization.update({ where: { id: auth.org.id }, data: input });
  await audit(rootDb, {
    organizationId: auth.org.id,
    actorId: auth.user.id,
    action: 'UPDATE',
    entity: 'Organization',
    entityId: auth.org.id,
    summary: `Updated company settings: ${Object.keys(input).join(', ')}`,
    ip: clientIp(request),
  });
  return ok(updated);
});
