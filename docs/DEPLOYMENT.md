# Deploying the CRM

Two processes share one PostgreSQL database:

- **web**: the Next.js app (pages and API). Applies migrations on start in Docker.
- **worker**: background jobs (follow-up reminders, overdue invoices, attendance sweep, Meta sync,
  WhatsApp automation sends). **Without it, reminders and automations never go out.**

## 1. Requirements

- Node.js 22 (or Docker), PostgreSQL 14+ with UTF-8 encoding
- A domain with HTTPS (required by Meta/WhatsApp webhooks and for secure cookies)

## 2. Configure

Copy `.env.example` to `.env` and fill in at least:

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | `postgresql://user:pass@host:5432/crm?schema=public` |
| `AUTH_SECRET` | yes | 32+ random characters. Changing it signs everyone out. |
| `APP_URL` | yes | Public URL, e.g. `https://crm.example.com` (used in emails, embed code and webhooks) |
| `SMTP_*`, `MAIL_FROM` | recommended | Invitations and "forgot password" emails. Without them, admins share links by hand. |
| `ANTHROPIC_API_KEY` | optional | AI replies in website chat and WhatsApp with Claude. Without an AI key, catalogue-based replies are used. |
| `GEMINI_API_KEY` | optional | AI replies with Gemini instead (Google AI Studio key). `GEMINI_MODEL` overrides the default `gemini-flash-latest`; `GEMINI_FALLBACK_MODEL` (default `gemini-flash-lite-latest`) answers when it is busy. |
| `AI_PROVIDER` | optional | `claude` or `gemini`, when both keys are set (Claude otherwise). |
| `META_APP_SECRET`, `META_VERIFY_TOKEN`, `META_ACCESS_TOKEN` | optional | Facebook/Instagram lead ads and campaign sync |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_BUSINESS_ACCOUNT_ID` | optional | WhatsApp inbox, automations, broadcasts |

Never commit `.env`.

## 3a. Run with Docker (single server)

```bash
docker compose up -d --build
```

Starts Postgres, `web` on port 3000 and `worker`. Put a reverse proxy (Caddy, Nginx, a load
balancer) in front for HTTPS. Data lives in the `pgdata` volume; back it up (see below).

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

- Back up Postgres daily (`pg_dump -Fc`) and keep copies off the server. Uploaded files live in
  `/app/uploads` (Docker volume `uploads`).
- To upgrade: pull the new code, `docker compose up -d --build` (migrations apply on start). Without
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
- Public endpoints (chat, forms, login, password reset) are rate limited per IP. The limiter is
  in memory: behind several web instances, put a shared limiter (or the proxy's) in front.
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
so run them a few times an hour at most.
