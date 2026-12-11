/** Small helpers shared by module pages and API routes. */
import type { Prisma, Role } from '@prisma/client';
import { clientIp } from '@/lib/api';
import { audit } from '@/lib/audit';
import type { AuthContext, OrgContext } from '@/lib/auth';
import { formatDate } from '@/lib/dates';
import type { Db } from '@/lib/db';
import { formatMoney, localeFor } from '@/lib/format';
import { hasPermission } from '@/lib/permissions';

type MoneyLike = number | string | { toString(): string } | null | undefined;

/** Money and date formatting in the company's currency, locale and time zone. */
export function formatters(org: Pick<OrgContext, 'currency' | 'country' | 'timezone'>) {
  const locale = localeFor(org.country);
  return {
    money: (v: MoneyLike) => formatMoney(v, org.currency, org.country),
    /** A moment (timestamp), shown in the company's time zone. */
    date: (v: Date | string | null | undefined) => formatDate(v, org.timezone, locale),
    /** A calendar date stored as @db.Date (UTC midnight). */
    day: (v: Date | string | null | undefined) => formatDate(v, 'UTC', locale),
    time: (v: Date | string | null | undefined) =>
      v ? new Intl.DateTimeFormat(locale, { timeZone: org.timezone, hour: '2-digit', minute: '2-digit' }).format(new Date(v)) : '—',
    dateTime: (v: Date | string | null | undefined) =>
      v
        ? new Intl.DateTimeFormat(locale, { timeZone: org.timezone, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(v))
        : '—',
  };
}

/** YYYY-MM-DD of a @db.Date value, for date inputs. */
export const isoDay = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : '');

/** Active staff (not client logins) of the current company, for "assign to" pickers. */
export async function staffOptions(db: Db, roles?: Role[]) {
  const rows = await db.membership.findMany({
    where: { status: 'ACTIVE', role: roles ? { in: roles } : { not: 'CLIENT' }, user: { active: true } },
    select: { userId: true, role: true, user: { select: { name: true } } },
    orderBy: { user: { name: 'asc' } },
  });
  return rows.map((r) => ({ value: r.userId, label: r.user.name, role: r.role }));
}

/** Write an audit row for the signed-in person. */
export function logAudit(
  tx: Db,
  auth: AuthContext,
  request: Request | null,
  e: { action: string; entity: string; entityId?: string; summary: string; before?: Prisma.InputJsonValue; after?: Prisma.InputJsonValue }
) {
  return audit(tx, { organizationId: auth.org.id, actorId: auth.user.id, ip: request ? clientIp(request) : undefined, ...e });
}

/** Projects a member may see: all, or those they manage or have tasks on. */
export function projectScopeFor(auth: Pick<AuthContext, 'role' | 'user'>): Prisma.ProjectWhereInput {
  if (hasPermission(auth.role, 'projects.view.all')) return {};
  return { OR: [{ managerId: auth.user.id }, { tasks: { some: { assignedToId: auth.user.id } } }] };
}

export const can = (auth: Pick<AuthContext, 'role'>, p: Parameters<typeof hasPermission>[1]) => hasPermission(auth.role, p);

export const enumOptions = (values: readonly string[]) =>
  values.map((v) => ({ value: v, label: v.charAt(0) + v.slice(1).toLowerCase().replace(/_/g, ' ') }));

/** CSV text from rows; cells are quoted and formula-leading characters neutralised. */
export function toCsv(head: string[], rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  return [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}

export function csvResponse(filename: string, csv: string) {
  return new Response('﻿' + csv, {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${filename}"` },
  });
}
