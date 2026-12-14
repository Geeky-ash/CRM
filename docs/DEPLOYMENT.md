# Deploying the CRM

Two processes share one PostgreSQL database. **All data of every company (leads, clients,
invoices, staff, chats, settings) is stored in that database**, separated by company. There is no
fallback store: without `DATABASE_URL` the server refuses to start and says so.

- **web**: the Next.js app (pages and API). Applies migrations on start in Docker.
- **worker**: background jobs (follow-up reminders, overdue invoices, attendance sweep, Meta sync,
  WhatsApp automation sends). **Without it, reminders and automations never go out.**

## 1. Requirements

- Node.js 22 (or Docker)
- PostgreSQL 14+ with UTF-8 encoding: a managed service (Supabase, Neon, Amazon RDS...) or
  Postgres on your own server (the Docker setup below can run it for you)
- A domain with HTTPS (required by Meta/WhatsApp webhooks and for secure cookies)

## 2. Configure

Copy `.env.example` to `.env` and fill in at least:

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | `postgresql://user:pass@host:5432/crm?schema=public`. Neon: see 2a; Supabase: 2b. |
| `MIGRATE_DATABASE_URL` | with a pooler | Direct (non-pooled) address used for migrations and backups when `DATABASE_URL` goes through a transaction pooler such as Neon's `-pooler` host. |
| `AUTH_SECRET` | yes | 32+ random characters. Changing it signs everyone out. |
| `APP_URL` | yes | Public URL, e.g. `https://crm.example.com` (used in emails, embed code and webhooks) |
| `CRON_SECRET` | on Vercel | 32+ random characters. Switches on `/api/cron/jobs`, which runs background jobs on hosts without an always-on worker (see 3c). |
| `SMTP_*`, `MAIL_FROM` | recommended | Invitations and "forgot password" emails. Without them, admins share links by hand. |
| `ANTHROPIC_API_KEY` | optional | AI replies in website chat and WhatsApp with Claude. Without an AI key, catalogue-based replies are used. |
| `GEMINI_API_KEY` | optional | AI replies with Gemini instead (Google AI Studio key). `GEMINI_MODEL` overrides the default `gemini-flash-latest`; `GEMINI_FALLBACK_MODEL` (default `gemini-flash-lite-latest`) answers when it is busy. |
| `AI_PROVIDER` | optional | `claude` or `gemini`, when both keys are set (Claude otherwise). |
| `META_APP_SECRET`, `META_VERIFY_TOKEN`, `META_ACCESS_TOKEN` | optional | Facebook/Instagram lead ads and campaign sync |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_BUSINESS_ACCOUNT_ID` | optional | WhatsApp inbox, automations, broadcasts |

Never commit `.env`. On start the server checks these values and stops with a `[config]`
message naming anything missing or unsafe (no database, short or placeholder `AUTH_SECRET`,
no `APP_URL` in production); it warns about plain-http `APP_URL` and missing SMTP.

## 2a. Database on Neon

1. Create a project in the region nearest your users (`aws-ap-southeast-1`, Singapore, for India),
   with a database `crm` and a role `crm_app`:

   ```bash
   neon projects create --name crm --region-id aws-ap-southeast-1 --database crm --role crm_app
   ```

2. Copy two addresses from the project's Connect dialog (or `neon connection-string`):

   ```
   # App traffic through Neon's pooler (host contains -pooler):
   DATABASE_URL="postgresql://crm_app:<password>@<endpoint>-pooler.<region>.aws.neon.tech/crm?sslmode=require&pgbouncer=true&connect_timeout=15&connection_limit=5"
   # Migrations and backups, direct to Postgres:
   MIGRATE_DATABASE_URL="postgresql://crm_app:<password>@<endpoint>.<region>.aws.neon.tech/crm?sslmode=require&connect_timeout=15"
   ```

   `pgbouncer=true` tells Prisma it is behind a transaction pooler; `connect_timeout=15` covers
   the moment a suspended compute takes to wake up.
3. Apply migrations over the direct address (Docker does this on start using
   `MIGRATE_DATABASE_URL`): `DATABASE_URL="$MIGRATE_DATABASE_URL" npx prisma migrate deploy`.
4. Plan: the Free plan includes 100 compute-hours per project per month (400 hours at 0.25 CU).
   The worker checks for jobs every few seconds, so the compute never scales to zero and needs
   about 180 hours a month: use the **Launch** plan (usage-based, no monthly minimum) for
   production. Neon keeps history for point-in-time restore; run the backup service below as
   well so a copy lives outside Neon.

## 2b. Database on Supabase

1. Create a project in the region nearest your users (Mumbai is `ap-south-1`).
2. In the SQL editor, create a login and a private schema for the CRM. Tables in this schema are
   not reachable through Supabase's public API keys:

   ```sql
   CREATE ROLE crm_app LOGIN PASSWORD '<long random password>';
   GRANT crm_app TO postgres;
   CREATE SCHEMA crm AUTHORIZATION crm_app;
   REVOKE ALL ON SCHEMA crm FROM PUBLIC;
   ALTER ROLE crm_app SET search_path = crm;
   GRANT CONNECT, CREATE ON DATABASE postgres TO crm_app;
   ```

3. Use the **Session pooler** address from Connect → Session pooler (port 5432; it works on
   IPv4 networks, unlike the direct address):

   ```
   DATABASE_URL="postgresql://crm_app.<project-ref>:<password>@aws-1-<region>.pooler.supabase.com:5432/postgres?schema=crm&sslmode=require&connection_limit=5"
   ```

   `connection_limit=5` per process keeps web + worker inside the pooler's limit; raise it on
   paid plans.
4. `npx prisma migrate deploy` (Docker does this on start).
5. Plan: the Free plan pauses projects after a week without use and has no backups. Use **Pro**
   (daily backups, point-in-time recovery as an add-on) for real customer data, and run the
   backup service below as well so a copy lives outside Supabase.

## 3a. Run with Docker (single server)

```bash
# Managed database (Neon, Supabase...), automatic HTTPS and nightly backups:
docker compose --profile https --profile backup up -d --build

# Or with Postgres on this server too (set POSTGRES_PASSWORD and point DATABASE_URL at host "db"):
docker compose --profile local-db --profile https --profile backup up -d --build
```

- `web` (port 3000) applies migrations on start; `worker` runs background jobs. Both restart
  automatically, and `web` has a health check on `/api/health`.
- `--profile https` runs Caddy, which gets and renews a certificate for `DOMAIN`. Point the
  domain's DNS at the server and open ports 80 and 443. Then set `APP_URL=https://<DOMAIN>`.
- `--profile local-db` keeps data in the `pgdata` volume, reachable only from the server itself.
- `--profile backup` writes a dated `pg_dump` of `DATABASE_URL` into `./backups` once a day
  and deletes dumps older than `BACKUP_KEEP_DAYS`. Set `DB_SCHEMA=crm` for the Supabase setup.
- The image never contains `.env` files (see `.dockerignore`); settings come from `.env` at run
  time.

## 3b. Run without Docker

```bash
npm ci
npx prisma migrate deploy
npm run build
npm start            # web, port 3000
npm run worker       # in a second service (systemd, pm2, a second container...)
```

Run exactly **one** worker per database, or several: jobs are claimed with row locks, so extra
workers are safe but not needed.

## 3c. Run on Vercel (free link, no server)

Vercel's free Hobby plan runs the web app with an `https://<project>.vercel.app` link. It is meant
for personal, non-commercial use: fine for a demo or trial, but move to Vercel Pro or your own
server (3a) once companies pay for the CRM. Pair it with a Neon database (2a); Neon's free plan
lets the database sleep while nobody uses the app.

1. Apply the migrations to the database once from your computer (2a, step 4). Vercel does not run them.
2. On vercel.com, sign in with GitHub, choose **Add New → Project** and import this repository.
   Pick a project name: it becomes the link, e.g. `my-crm` → `https://my-crm.vercel.app`.
3. Under **Environment Variables**, add for Production:
   - `DATABASE_URL`: the Neon **pooled** address (with `pgbouncer=true`)
   - `AUTH_SECRET`: `openssl rand -hex 32`
   - `APP_URL`: `https://<project>.vercel.app`
   - `CRON_SECRET`: another `openssl rand -hex 32`
   - optional: `GEMINI_API_KEY` / `ANTHROPIC_API_KEY`, `AI_PROVIDER`, `SMTP_*`, `MAIL_FROM`, Meta and WhatsApp keys
4. Click **Deploy**. Every push to `main` deploys again. Open `https://<project>.vercel.app/api/health`:
   it should answer `{"ok":true,"database":"up"}`. Then sign up the first company (section 4).

**Background jobs.** Vercel cannot keep `npm run worker` running, so the jobs it runs
(follow-up reminders, overdue tasks and invoices, WhatsApp automations, Meta sync) run through
`/api/cron/jobs` instead. `vercel.json` already calls it once a day, the most often the Hobby
plan allows. For a call every 10 minutes, create a free job on a scheduler such as cron-job.org:

- URL `https://<project>.vercel.app/api/cron/jobs`, method GET, every 10 minutes
- header `Authorization: Bearer <CRON_SECRET>`

Each call answers `{"ok":true,"data":{"ran":…,"failed":…,"more":…}}`. Messages triggered by an
event (a WhatsApp thank-you after a payment, say) go out on the next call, so up to 10 minutes later.
Every call wakes the Neon database, which then stays awake for 5 minutes: every 10 minutes uses roughly 90 of the free plan's 100 compute-hours a month, every 15 minutes about 60.

## 4. First company

- **SaaS (many companies):** open `/signup`. Each company gets a 14-day trial with every module.
- **One company (self-hosted):** set `ADMIN_EMAIL`, `ADMIN_PASSWORD` (10+ characters),
  `ADMIN_NAME`, `COMPANY_NAME`, `SEED_INDUSTRY` (`AGENCY`, `REAL_ESTATE`, `EDUCATION`, `GENERAL`)
  and run `npm run db:seed` (Docker runs it automatically). This company is on the Enterprise plan
  with no trial.

Platform commands (plans, trials, suspending a company): `npm run platform -- list` and see
`scripts/platform.ts`.

## 5. Integrations

### Email (SMTP)
Any SMTP provider works (Google Workspace, Microsoft 365, Amazon SES, Zoho, Postmark, Resend).
Port 465 uses TLS; 587 uses STARTTLS.

### Meta lead ads
1. Create a Meta app (Business type) and add the **Webhooks** and **Marketing API** products.
2. Set `META_APP_SECRET` (App settings → Basic) and choose any `META_VERIFY_TOKEN`.
3. Webhooks → Page → subscribe to `leadgen` with callback `APP_URL/api/webhooks/meta` and your verify token.
4. Create a system user with `ads_read`, `leads_retrieval`, `pages_manage_metadata`,
   `pages_show_list`; put its token in `META_ACCESS_TOKEN`.
5. Each company connects its ad account and page id in **Meta Ads**.

### WhatsApp Cloud API
1. In the same Meta app add **WhatsApp**; add a phone number.
2. Webhooks → WhatsApp Business Account → subscribe to `messages` with callback
   `APP_URL/api/webhooks/whatsapp` and the same verify token.
3. Put a permanent system-user token in `WHATSAPP_ACCESS_TOKEN` (and the WABA id in
   `WHATSAPP_BUSINESS_ACCOUNT_ID` to import templates with one click).
4. Each company enters its **phone number id** in AI Assistant → Setup. Incoming messages are
   routed to the company by that id.
5. Templates must be approved in WhatsApp Manager before automations and broadcasts can use them.

### Website
- Chat bubble: AI Assistant → Setup shows a one-line `<script>` for the company's site.
- Contact form: Meta Ads → "Your website's contact form" shows the form action URL.

## 6. Backups and upgrades

- Back up Postgres daily (`pg_dump -Fc`, or `--profile backup` above) and copy `./backups` off
  the server (another region, a different provider). Uploaded files live in `/app/uploads` (Docker
  volume `uploads`).
- Restore a dump into an empty database: `pg_restore --no-owner -d "<url without ?options>" crm-<date>.dump`.
  Test a restore once before you rely on the backups.
- To upgrade: pull the new code and rerun the same `docker compose ... up -d --build` command (migrations apply on start). Without
  Docker: `npm ci && npx prisma migrate deploy && npm run build`, then restart web and worker.
- Never run `prisma db push` against production; only `migrate deploy`.

## 7. Health and logs

- `GET /api/health` returns `200` when the app can reach the database (use it for uptime checks).
- The worker logs each job failure with the job type; failed jobs retry with back-off.
- Audit log: Reports → Audit log (admins), exportable as CSV.

## 8. Security notes

- Sessions are signed, HTTP-only cookies; changing a password or disabling a person ends their sessions.
- Every row is scoped to its company in the data layer (`src/lib/tenant-db.ts`).
- Cross-site writes are rejected except for webhooks and the public website-form endpoint.
- Webhooks verify Meta's signature when `META_APP_SECRET` is set (always set it in production).
- Public endpoints (chat, forms, login, sign-up, password reset) are rate limited per IP. The
  counters live in the database (`RateLimit` table), so they hold across restarts and across
  several web instances. Behind a proxy, the right-most `X-Forwarded-For` entry is used, so
  the proxy must set it (Caddy and Nginx do).
- `npm audit` (December 2026) reports moderate advisories only in build-time tooling: the Prisma
  CLI's dependencies and the copy of PostCSS bundled inside Next.js. Neither runs in the served
  app. Upgrade `prisma` and `next` when fixed releases land.

## 9. Checking an installation

Against a test database (never production), with the app and the worker running:

```bash
npm test                                          # unit tests
SMOKE_URL=http://localhost:3000 npm run smoke          # sign-up, isolation, settings
SMOKE_URL=http://localhost:3000 npm run smoke:modules  # every module end to end
```

Both smoke scripts create throwaway `@example.test` companies. Sign-ups are rate limited per IP,
so run them a few times an hour at most. On a test database, `DELETE FROM "RateLimit";` resets
the counters (restarting the app no longer does).
