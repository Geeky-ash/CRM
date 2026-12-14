import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkEnv } from '../src/lib/env-check';

const good = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://app:pw@db.example.com:5432/crm?sslmode=require',
  AUTH_SECRET: 'a3f1c9e07b5d42e8a6f0c1d3b9e7a5c2f4d6b8a0',
  APP_URL: 'https://crm.example.com',
  SMTP_HOST: 'smtp.example.com',
};

describe('checkEnv', () => {
  it('accepts a complete production configuration', () => {
    assert.deepEqual(checkEnv(good), { errors: [], warnings: [] });
  });

  it('stops the start when the database or secret is missing', () => {
    const { errors } = checkEnv({ ...good, DATABASE_URL: undefined, AUTH_SECRET: 'short' });
    assert.equal(errors.length, 2);
    assert.match(errors[0], /DATABASE_URL/);
    assert.match(errors[1], /AUTH_SECRET/);
  });

  it('rejects a placeholder secret and a non-postgres URL in production', () => {
    const { errors } = checkEnv({ ...good, AUTH_SECRET: 'change-me-change-me-change-me-change-me', DATABASE_URL: 'mysql://x' });
    assert.equal(errors.length, 2);
  });

  it('needs APP_URL in production but only warns in development', () => {
    assert.equal(checkEnv({ ...good, APP_URL: undefined }).errors.length, 1);
    const dev = checkEnv({ ...good, NODE_ENV: 'development', APP_URL: undefined });
    assert.equal(dev.errors.length, 0);
    assert.equal(dev.warnings.length, 1);
  });

  it('warns about plain http, Supabase without SSL and missing SMTP', () => {
    const { errors, warnings } = checkEnv({
      ...good,
      APP_URL: 'http://crm.example.com',
      DATABASE_URL: 'postgresql://app:pw@aws-1-ap-south-1.pooler.supabase.com:5432/postgres',
      SMTP_HOST: undefined,
    });
    assert.equal(errors.length, 0);
    assert.equal(warnings.length, 3);
  });

  it('checks the scheduled-jobs secret', () => {
    assert.equal(checkEnv({ ...good, CRON_SECRET: 'short' }).errors.length, 1);
    assert.deepEqual(checkEnv({ ...good, CRON_SECRET: 'x'.repeat(40) }).errors, []);
    assert.equal(checkEnv({ ...good, VERCEL: '1' }).warnings.length, 1);
    assert.deepEqual(checkEnv({ ...good, VERCEL: '1', CRON_SECRET: 'x'.repeat(40) }).warnings, []);
  });

  it('allows http for a local production run', () => {
    assert.deepEqual(checkEnv({ ...good, APP_URL: 'http://localhost:3000' }).warnings, []);
  });
});
