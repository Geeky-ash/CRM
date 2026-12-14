#!/bin/sh
set -e

# Only the web container applies migrations (set RUN_MIGRATIONS=false on the worker).
if [ "${RUN_MIGRATIONS:-true}" = "true" ] && [ -n "$DATABASE_URL" ]; then
  echo "Applying database migrations..."
  # Behind a pooler in transaction mode (Neon's -pooler host, Supabase's port 6543), migrations need
  # the direct address: set MIGRATE_DATABASE_URL to it. Otherwise DATABASE_URL is used.
  DATABASE_URL="${MIGRATE_DATABASE_URL:-$DATABASE_URL}" ./node_modules/.bin/prisma migrate deploy
  echo "Seeding (idempotent)..."
  ./node_modules/.bin/tsx prisma/seed.ts || echo "Seed skipped: $?"
fi

exec "$@"
