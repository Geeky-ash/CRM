import type { Role } from '@prisma/client';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { forbidden, unauthorized } from '@/lib/api';
import { db } from '@/lib/db';
import { moduleByHref } from '@/lib/modules';
import { hasAnyPermission, type Permission } from '@/lib/permissions';
import { SESSION_COOKIE, verifySession } from '@/lib/session';

export interface CurrentUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  designation: string | null;
  avatarUrl: string | null;
}

/** The signed-in user, re-read from the database once per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const store = await cookies();
  const claims = await verifySession(store.get(SESSION_COOKIE)?.value);
  if (!claims) return null;

  const user = await db.user.findUnique({
    where: { id: claims.sub },
    select: { id: true, email: true, name: true, role: true, designation: true, avatarUrl: true, active: true, tokenVersion: true },
  });
  if (!user || !user.active || user.tokenVersion !== claims.tv) return null;

  const { active: _active, tokenVersion: _tv, ...current } = user;
  return current;
});

// ---- API route guards (throw HttpError) ----

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw unauthorized();
  return user;
}

/** Passes if the user has at least one of the given permissions. */
export async function requirePermission(...permissions: Permission[]): Promise<CurrentUser> {
  const user = await requireUser();
  if (!hasAnyPermission(user.role, permissions)) throw forbidden();
  return user;
}

// ---- Page guards (redirect) ----

export async function requirePageUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  return user;
}

export async function requirePagePermission(...permissions: Permission[]): Promise<CurrentUser> {
  const user = await requirePageUser();
  if (!hasAnyPermission(user.role, permissions)) redirect('/');
  return user;
}

/** Page guard using the permissions declared for the module in `modules.ts`. */
export async function requireModule(href: string): Promise<CurrentUser> {
  return requirePagePermission(...moduleByHref(href).anyOf);
}
