import type { Prisma } from '@prisma/client';
import type { Db } from '@/lib/db';

export interface AuditEntry {
  organizationId: string;
  actorId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  summary: string;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
  ip?: string | null;
}

export function audit(db: Db, entry: AuditEntry) {
  return db.auditLog.create({ data: entry });
}
