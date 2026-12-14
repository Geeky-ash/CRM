/**
 * Checks the server's settings once at start-up (see src/instrumentation.ts), so a missing or bad
 * value stops the server with a clear message instead of failing on the first request.
 * Errors stop the start; warnings are printed and the server carries on.
 */
export interface EnvReport {
  errors: string[];
  warnings: string[];
}

type Env = Record<string, string | undefined>;

function isLocalHost(host: string) {
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.localhost');
}

export function checkEnv(env: Env): EnvReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const production = env.NODE_ENV === 'production';

  const dbUrl = env.DATABASE_URL?.trim();
  if (!dbUrl) {
    errors.push('DATABASE_URL is not set. Every company\'s data lives in this PostgreSQL database; see docs/DEPLOYMENT.md.');
  } else if (!/^postgres(ql)?:\/\//.test(dbUrl)) {
    errors.push('DATABASE_URL must start with postgresql:// (or postgres://).');
  } else if (production && /supabase\.(co|com)/.test(dbUrl) && !/sslmode=require/.test(dbUrl)) {
    warnings.push('DATABASE_URL points at Supabase without sslmode=require; add it so traffic to the database is encrypted.');
  }

  const secret = env.AUTH_SECRET ?? '';
  if (secret.length < 32) {
    errors.push('AUTH_SECRET must be a random value of at least 32 characters (for example: openssl rand -hex 32).');
  } else if (production && /change|secret|example|placeholder/i.test(secret)) {
    errors.push('AUTH_SECRET still looks like a placeholder; generate a random value (openssl rand -hex 32).');
  }

  const appUrl = env.APP_URL?.trim();
  if (!appUrl) {
    (production ? errors : warnings).push('APP_URL is not set. It is the public address used in emails, the chat embed code and webhooks.');
  } else {
    let parsed: URL | null = null;
    try {
      parsed = new URL(appUrl);
    } catch {
      errors.push(`APP_URL is not a valid URL: ${appUrl}`);
    }
    if (parsed && production && parsed.protocol !== 'https:' && !isLocalHost(parsed.hostname)) {
      warnings.push('APP_URL is not https. Sign-in cookies are marked secure in production, and Meta/WhatsApp webhooks require https.');
    }
  }

  if (production && !env.SMTP_HOST) {
    warnings.push('SMTP_HOST is not set: invitations and password resets show their link on screen instead of emailing it.');
  }
  const cronSecret = env.CRON_SECRET?.trim();
  if (cronSecret && cronSecret.length < 32) {
    errors.push('CRON_SECRET must be a random value of at least 32 characters (for example: openssl rand -hex 32).');
  }
  if (production && env.VERCEL && !cronSecret) {
    warnings.push('CRON_SECRET is not set: on Vercel there is no worker, so reminders, overdue marking and WhatsApp automations will not run. See docs/DEPLOYMENT.md.');
  }
  if (env.AI_PROVIDER && !['claude', 'gemini'].includes(env.AI_PROVIDER)) {
    warnings.push(`AI_PROVIDER must be "claude" or "gemini" (got "${env.AI_PROVIDER}"); the default is used.`);
  }

  return { errors, warnings };
}
