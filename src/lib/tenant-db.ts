/**
 * Company-scoped database access. Every query made through `tenantDb(orgId)` on a model that has
 * `organizationId` is restricted to that company:
 *   - reads, updates, deletes, counts, aggregates: `organizationId` is added to `where`
 *   - create / createMany / upsert: `organizationId` is forced on the written data
 * This is the main guard against one company seeing another's data. Rules for callers:
 *   - Write foreign keys as scalar ids (`assignedToId`), not `connect`, so data stays "unchecked" input.
 *   - Nested creates (e.g. `activities: { create: {...} }`) must pass `organizationId` themselves;
 *     TypeScript enforces this because the column is required.
 *   - Raw SQL ($queryRaw) is NOT scoped: always filter by organization id by hand.
 */
import { Prisma, type PrismaClient } from '@prisma/client';
import { db } from '@/lib/db';

export const TENANT_MODELS: ReadonlySet<string> = new Set(
  Prisma.dmmf.datamodel.models.filter((m) => m.fields.some((f) => f.name === 'organizationId')).map((m) => m.name)
);

type AnyArgs = Record<string, any>;

export function scopeArgs(orgId: string, model: string, operation: string, args: AnyArgs | undefined): AnyArgs {
  if (!TENANT_MODELS.has(model)) return args ?? {};
  const a: AnyArgs = { ...(args ?? {}) };
  switch (operation) {
    case 'create':
      a.data = { ...a.data, organizationId: orgId };
      break;
    case 'createMany':
    case 'createManyAndReturn':
      a.data = (Array.isArray(a.data) ? a.data : [a.data]).map((row: AnyArgs) => ({ ...row, organizationId: orgId }));
      break;
    case 'upsert':
      a.where = { ...a.where, organizationId: orgId };
      a.create = { ...a.create, organizationId: orgId };
      break;
    default:
      // findUnique(OrThrow), findFirst(OrThrow), findMany, count, aggregate, groupBy,
      // update, updateMany(AndReturn), delete, deleteMany
      a.where = { ...a.where, organizationId: orgId };
      if (a.data && typeof a.data === 'object' && 'organizationId' in a.data) {
        // Never let an update move a record to another company.
        const { organizationId: _ignored, ...rest } = a.data;
        a.data = rest;
      }
  }
  return a;
}

/**
 * A Prisma client limited to one company. Typed as PrismaClient: query extensions do not change
 * any method signatures, so the cast only hides Prisma's extended-client generics.
 */
export function tenantDb(orgId: string): PrismaClient {
  if (!orgId) throw new Error('tenantDb requires an organization id');
  return db.$extends({
    name: 'tenant-scope',
    query: {
      $allModels: {
        $allOperations({ model, operation, args, query }) {
          return query(scopeArgs(orgId, model, operation, args as AnyArgs) as typeof args);
        },
      },
    },
  }) as unknown as PrismaClient;
}
