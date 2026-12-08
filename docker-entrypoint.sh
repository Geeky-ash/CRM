#!/bin/sh
set -e

# Only the web container applies migrations (set RUN_MIGRATIONS=false on the worker).
if [ "${RUN_MIGRATIONS:-true}" = "true" ] && [ -n "$DATABASE_URL" ]; then
  echo "Applying database migrations..."
  ./node_modules/.bin/prisma migrate deploy
  echo "Seeding (idempotent)..."
  ./node_modules/.bin/tsx prisma/seed.ts || echo "Seed skipped: $?"
fi

exec "$@"
