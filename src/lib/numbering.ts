import type { Db } from '@/lib/db';
import { financialYear } from '@/lib/dates';

export type DocumentKind = 'INV' | 'QT' | 'RCPT';

const PREFIX = () => process.env.DOC_PREFIX || 'SI';

export function formatDocumentNumber(kind: DocumentKind, fy: string, n: number, prefix = PREFIX()): string {
  return `${prefix}/${fy}/${kind}-${String(n).padStart(4, '0')}`;
}

/**
 * Next number in a series, e.g. SI/2026-27/INV-0001. One atomic upsert, so concurrent requests
 * (and multiple app instances) never get the same number. Call inside the transaction that
 * creates the document so a rollback does not burn a number.
 */
export async function nextDocumentNumber(db: Db, kind: DocumentKind, moment = new Date()): Promise<string> {
  const fy = financialYear(moment);
  const key = `${kind}/${fy}`;
  const rows = await db.$queryRaw<{ next: number }[]>`
    INSERT INTO "DocumentSeries" ("key", "next") VALUES (${key}, 2)
    ON CONFLICT ("key") DO UPDATE SET "next" = "DocumentSeries"."next" + 1
    RETURNING "next"`;
  return formatDocumentNumber(kind, fy, Number(rows[0].next) - 1);
}
