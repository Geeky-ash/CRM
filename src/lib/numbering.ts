import type { Db } from '@/lib/db';
import { financialYear } from '@/lib/dates';

export type DocumentKind = 'INV' | 'QT' | 'RCPT';

/** e.g. "INV/2026-27/0007", or with a company prefix "ACME/INV/2026-27/0007". */
export function formatDocumentNumber(kind: DocumentKind, fy: string, n: number, prefix = ''): string {
  return [prefix.trim(), kind, fy, String(n).padStart(4, '0')].filter(Boolean).join('/');
}

/**
 * Next number in a company's series. One atomic upsert, so concurrent requests and several app
 * instances never get the same number. Call inside the transaction that creates the document so
 * a rollback does not burn a number. Raw SQL is not tenant-scoped: the org id is passed explicitly.
 */
export async function nextDocumentNumber(
  db: Db,
  org: { id: string; country: string; timezone: string; docPrefix: string },
  kind: DocumentKind,
  moment = new Date()
): Promise<string> {
  const fy = financialYear(moment, org.country, org.timezone);
  const key = `${kind}/${fy}`;
  const rows = await db.$queryRaw<{ next: number }[]>`
    INSERT INTO "DocumentSeries" ("organizationId", "key", "next") VALUES (${org.id}, ${key}, 2)
    ON CONFLICT ("organizationId", "key") DO UPDATE SET "next" = "DocumentSeries"."next" + 1
    RETURNING "next"`;
  return formatDocumentNumber(kind, fy, Number(rows[0].next) - 1, org.docPrefix);
}
