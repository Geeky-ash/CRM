/**
 * Fixed-window request limiter stored in Postgres (`RateLimit` table), so limits survive restarts
 * and are shared by every app instance. One atomic upsert per check: the first hit in a window
 * creates or resets the row, later hits increment it.
 */
import { db } from '@/lib/db';

/** Roughly one check in this many also deletes expired rows, so the table stays small. */
const CLEANUP_EVERY = 200;

/**
 * Returns true while `key` has been seen at most `limit` times in the current window.
 * Times are compared in UTC explicitly, matching how Prisma stores DateTime columns.
 */
export async function rateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "count", "resetAt")
    VALUES (${key}, 1, (now() AT TIME ZONE 'UTC') + ${windowMs / 1000}::double precision * interval '1 second')
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."resetAt" <= (now() AT TIME ZONE 'UTC') THEN 1 ELSE "RateLimit"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimit"."resetAt" <= (now() AT TIME ZONE 'UTC')
        THEN (now() AT TIME ZONE 'UTC') + ${windowMs / 1000}::double precision * interval '1 second'
        ELSE "RateLimit"."resetAt" END
    RETURNING "count"`;

  if (Math.random() * CLEANUP_EVERY < 1) {
    db.$executeRaw`DELETE FROM "RateLimit" WHERE "resetAt" < (now() AT TIME ZONE 'UTC')`.catch(() => {});
  }
  return Number(rows[0]?.count ?? 1) <= limit;
}
