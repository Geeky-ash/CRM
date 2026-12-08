import type { Industry, Plan, Role, TaxSystem } from '@prisma/client';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { forbidden, HttpError, unauthorized } from '@/lib/api';
import { db } from '@/lib/db';
import { isModuleEnabled, moduleByHref } from '@/lib/modules';
import { hasAnyPermission, type Permission } from '@/lib/permissions';
import { SESSION_COOKIE, verifySession } from '@/lib/session';
import { tenantDb } from '@/lib/tenant-db';
import { termsFor, type Terminology } from '@/lib/terminology';

export interface OrgContext {
  id: string;
  name: string;
  slug: string;
  industry: Industry;
  plan: Plan;
  trialEndsAt: Date | null;
  country: string;
  currency: string;
  timezone: string;
  taxSystem: TaxSystem;
  stateCode: string | null;
  brandColor: string;
  logoUrl: string | null;
  docPrefix: string;
  enabledModules: string[];
  terms: Terminology;
}

export interface AuthContext {
  user: { id: string; email: string; name: string; avatarUrl: string | null };
  role: Role;
  designation: string | null;
  membershipId: string;
  org: OrgContext;
  /** Database client limited to this company. Use it for all business data. */
  db: ReturnType<typeof tenantDb>;
}

/** The signed-in user in their current company, re-read from the database once per request. */
export const getAuth = cache(async (): Promise<AuthContext | null> => {
  const store = await cookies();
  const claims = await verifySession(store.get(SESSION_COOKIE)?.value);
  if (!claims) return null;

  const membership = await db.membership.findUnique({
    where: { organizationId_userId: { organizationId: claims.org, userId: claims.sub } },
    include: { user: true, organization: true },
  });
  if (!membership || membership.status !== 'ACTIVE') return null;
  const { user, organization: o } = membership;
  if (!user.active || user.tokenVersion !== claims.tv || o.status !== 'ACTIVE') return null;

  return {
    user: { id: user.id, email: user.email, name: user.name, avatarUrl: user.avatarUrl },
    role: membership.role,
    designation: membership.designation,
    membershipId: membership.id,
    org: {
      id: o.id,
      name: o.name,
      slug: o.slug,
      industry: o.industry,
      plan: o.plan,
      trialEndsAt: o.trialEndsAt,
      country: o.country,
      currency: o.currency,
      timezone: o.timezone,
      taxSystem: o.taxSystem,
      stateCode: o.stateCode,
      brandColor: o.brandColor,
      logoUrl: o.logoUrl,
      docPrefix: o.docPrefix,
      enabledModules: o.enabledModules,
      terms: termsFor(o.terminology),
    },
    db: tenantDb(o.id),
  };
});

// ---- API route guards (throw HttpError) ----

export async function requireAuth(): Promise<AuthContext> {
  const auth = await getAuth();
  if (!auth) throw unauthorized();
  return auth;
}

/** Passes if the user has at least one of the given permissions. */
export async function requirePermission(...permissions: Permission[]): Promise<AuthContext> {
  const auth = await requireAuth();
  if (!hasAnyPermission(auth.role, permissions)) throw forbidden();
  return auth;
}

/** API guard for a module: plan + company switch + role permission. */
export async function requireModuleApi(href: string, ...permissions: Permission[]): Promise<AuthContext> {
  const mod = moduleByHref(href);
  const auth = await requirePermission(...(permissions.length ? permissions : mod.anyOf));
  if (!isModuleEnabled(auth.org, mod.key)) throw new HttpError(403, 'This module is not enabled for your company.');
  return auth;
}

// ---- Page guards (redirect) ----

export async function requirePageAuth(): Promise<AuthContext> {
  const auth = await getAuth();
  if (!auth) redirect('/login');
  return auth;
}

/** Page guard using the module's declared permissions, plan and company switch. */
export async function requireModule(href: string): Promise<AuthContext> {
  const auth = await requirePageAuth();
  const mod = moduleByHref(href);
  if (!isModuleEnabled(auth.org, mod.key) || !hasAnyPermission(auth.role, mod.anyOf)) redirect('/');
  return auth;
}
