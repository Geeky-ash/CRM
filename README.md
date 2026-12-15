# CRM

A multi-company CRM that any business can sign up for. Each company gets its own isolated workspace with its own team, pipeline, custom fields, wording, branding, currency, tax system and time zone. It is built India-first (GST, INR, WhatsApp, Indian financial year) and also works for companies elsewhere.

Ready-made setups for four kinds of business, picked at sign-up:

| Template | Records are called | Pipeline (excerpt) | Extra fields (excerpt) |
| --- | --- | --- | --- |
| IT / digital agency | Leads → Clients → Projects | Requirements → Proposal sent → Negotiation → Won | Service, budget range, timeline |
| Real estate | Enquiries → Buyers → Bookings | Site visit scheduled → Site visit done → Booked | Property type, configuration, location, unit, carpet area |
| Education / coaching | Enquiries → Students → Enrolments | Counselling → Demo class → Application → Enrolled | Course, qualification, batch, parent's phone |
| Services & trading SMB | Leads → Customers → Orders | Quotation sent → Negotiation → Won | Product / service, quantity, credit days |

After sign-up, a company can change all of this in **Settings**: rename records, edit pipeline stages, add custom fields, switch modules on or off.

**Public page:** visitors without a session see the landing page at `/` (a static page in `public/landing/`, served by a rewrite in `src/middleware.ts`); signed-in people go straight to their first module. Its copy only claims what is built; the paid plan prices in `src/lib/plans.ts` are placeholders and are not shown there.

**Status:** every module is built and works end to end. There is no demo or sample data: a fresh install is empty until a company signs up (or the optional seed creates the first admin from environment variables).

| Module | What it does |
| --- | --- |
| Dashboard | Pipeline by stage, weighted forecast, money outstanding, today's follow-ups and tasks |
| Leads | List and board, lead score, follow-ups, activity timeline, CSV import/export, convert to client + project |
| Meta Ads | Ad accounts, campaign sync (spend, CTR, cost per lead), lead ads arriving in real time, website form endpoint |
| Sales Targets | Daily/weekly/monthly targets, leaderboard, incentives that post to the cashbook when paid |
| Clients | 360° profile, requirement forms with approval, client portal logins |
| Projects | Tasks, milestones (instalments) billed from Finance, client approval of deliverables |
| Finance | GST quotations and invoices, partial payments with receipts, overdue reminders, cashbook, purchases, parties, catalogue with stock |
| HR | Check-in/out, breaks, late/half-day rules, leave and permission with balances and approval, directory |
| Reports | 11 reports across sales, delivery, HR and finance with CSV export, plus the audit log |
| Team Chat | Groups, direct messages, project rooms and client rooms, mentions |
| AI Assistant | Service catalogue, website chat widget, WhatsApp inbox, WhatsApp automations and broadcasts |
| Client portal | Progress and milestones, approve or send back deliverables, invoices, requirement forms |

Also: global search (`Ctrl/⌘ K`), notification centre, password reset by email, per-company branding and wording. How it compares with HubSpot, Zoho, Salesforce, Pipedrive, Freshsales and LeadSquared: [docs/COMPARISON.md](docs/COMPARISON.md). Deployment and integration set-up: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). New to the app? Start with the step-by-step [Getting started guide](docs/GETTING_STARTED.md). Day-to-day administration: [docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md).

## Video guide

[![Video guide: from an Instagram ad to a paid, delivered project](docs/video/cover.jpg)](docs/video/webdose-crm-guide.mp4)

**[Watch the video guide](docs/video/webdose-crm-guide.mp4)** (11 min, 1080p, captioned, no sound). On GitHub, open the file and choose *View raw* or *Download* to play it.

**[Watch it with Hindi narration](docs/video/webdose-crm-guide-hindi.mp4)** (11 min, 1080p, captioned, Hinglish voice-over). The same video, with each step explained in Hindi as its caption appears.

It follows one customer of a web agency, Neha from a bakery in Pune, through 21 steps:

1. **The ad and the lead form:** she sees the agency's ad on Instagram and fills in the instant form.
2. **How the lead reaches the CRM:** the Meta webhook creates the lead, gives it to the sales rep with the lightest load and notifies her.
3. **WhatsApp, the AI assistant and the inbox:** an automatic welcome message, the AI answering her question from the service catalogue, then the rep taking over the chat.
4. **Calls, follow-ups and the pipeline:** call notes, stages, lead quality and deal value, a follow-up and its reminders.
5. **Quotation and winning the deal:** a GST quotation, "Proposal sent", her yes, and conversion to a client.
6. **Client, project and milestones:** the project and its billing milestones, created with the conversion.
7. **GST invoice and UPI payment:** the invoice on WhatsApp, the payment recorded with its UPI reference, a thank-you message.
8. **Client portal and the owner's view:** she approves the delivered work in her portal; the owner sees what the ad campaign produced.

The CRM screens are recordings of this app with sample data. The Instagram, phone and diagram scenes are illustrations of what happens outside the CRM.

## Stack

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · PostgreSQL · Prisma 6 · Zod · jose (sessions) · bcrypt · Nodemailer (SMTP) · Claude or Gemini (AI replies) · Meta Graph / WhatsApp Cloud API.

## Getting started

Needs Node.js 20+ and PostgreSQL 14+ (or Docker). The database must use UTF-8 encoding (the default almost everywhere; on Windows installs check with `\l` in psql).

```bash
npm install
cp .env.example .env          # set DATABASE_URL and AUTH_SECRET
npx prisma migrate deploy     # create tables
npm run dev                   # http://localhost:3000 → "Create your workspace"
npm run worker                # background jobs, in a second terminal
```

Open `/signup`, pick an industry and create a company. You become its admin, on a 14-day trial with every module. Invite your team from **Settings → Team**.

For a single self-hosted install you can instead set `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `COMPANY_NAME` and `SEED_INDUSTRY` and run `npm run db:seed`, which creates the first company only when none exists.

With Docker: `docker compose --profile local-db up -d --build` (Postgres, web and worker), or point `DATABASE_URL` at a managed database such as Supabase and drop the profile. HTTPS and nightly backups are one flag each; see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

| Script | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `start` | Production build and server |
| `npm run worker` | Background job runner (reminders, overdue sweeps, Meta sync, WhatsApp sends). Must run in production, unless a scheduler calls `/api/cron/jobs` instead (see below). |
| `npm test` | Unit tests |
| `npm run smoke` | End-to-end checks against a running app (`SMOKE_URL`, default `http://localhost:3000`); use a test database |
| `npm run typecheck` | TypeScript check |
| `npm run db:migrate` | Create a new migration after editing `schema.prisma` |
| `npm run db:deploy` | Apply migrations |
| `npm run db:seed` | Optional first company for self-hosting |
| `npm run data:check` | Creates test companies and checks every section stores its data under the right company (local test database only) |

## Live deployment

The app runs on Vercel at **https://geeky-ash-crm.vercel.app**, with its data in a Neon Postgres database in Singapore. The Vercel functions run in Singapore too (`sin1`), next to the database. Every push to `main` deploys again. Setup steps: [docs/DEPLOYMENT.md, section 3c](docs/DEPLOYMENT.md).

### Background jobs (cron job)

Vercel cannot keep `npm run worker` running, so the background jobs run through `/api/cron/jobs` on a schedule instead. Each call runs whatever is due: follow-up reminders, overdue tasks and invoices, WhatsApp automation messages and Meta ad sync.

| | |
| --- | --- |
| Scheduler | [cron-job.org](https://console.cron-job.org) job "CRM background jobs" |
| URL | `https://geeky-ash-crm.vercel.app/api/cron/jobs` (GET) |
| Schedule | Every 10 minutes |
| Header | `Authorization: Bearer <CRON_SECRET>` |
| Backstop | `vercel.json` also calls it once a day (the most the Vercel Hobby plan allows) |

- `CRON_SECRET` is set in the Vercel project (Production) and must match the header exactly. It is never committed: a local copy lives in the git-ignored `.env.vercel.local`. Without `CRON_SECRET` the endpoint is switched off.
- A good call answers `200` with `{"ok":true,"data":{"ran":…,"failed":…,"more":…}}`. A `401` means the header does not match the secret (check the space after `Bearer` and that no quotes were copied); a `503` means `CRON_SECRET` is missing in Vercel.
- Run results show under **Last Events** on the cron-job.org dashboard, which also emails on repeated failures.
- To change the secret: generate a new one (`openssl rand -hex 32`), update `CRON_SECRET` in Vercel and redeploy, then update the header on cron-job.org.
- Messages triggered by an event (a WhatsApp thank-you after a payment, say) go out on the next call, so up to 10 minutes later. Each call wakes the Neon database, which then stays awake for 5 minutes, so every 10 minutes uses roughly 90 of the free plan's 100 compute-hours a month. If Neon warns about the limit, change the schedule to every 15 minutes (about 60).

### Email (Brevo)

Invitations, password resets and client-portal links are emailed through [Brevo](https://app.brevo.com) over SMTP, on its free plan (300 emails a day). The app talks plain SMTP ([src/lib/mail.ts](src/lib/mail.ts)), so switching provider only means changing these settings. Without `SMTP_HOST`, nothing is emailed and the links show on screen to share by hand.

| Vercel setting (Production) | Value | Where it comes from in Brevo |
| --- | --- | --- |
| `SMTP_HOST` | `smtp-relay.brevo.com` | Settings → SMTP & API → SMTP |
| `SMTP_PORT` | `587` | same page |
| `SMTP_USER` | the SMTP **Login** (`…@smtp-brevo.com`), not your own email | same page |
| `SMTP_PASS` | the SMTP key (starts `xsmtpsib-`), stored as *sensitive* | same page → **Generate SMTP key**, named "CRM on Vercel" |
| `MAIL_FROM` | `CRM <verified sender address>` | Settings → Senders, domains, IPs → Senders |

- The real values are never committed: a local copy lives in the git-ignored `.env.vercel.local`. After changing any of them in Vercel, redeploy so the site picks them up.
- **The sender must be verified in Brevo**, and the Brevo account needs its phone number verified before anything is sent.
- **Leave "Activate for SMTP keys" (IP blocking) off** in Brevo: Vercel sends from changing IP addresses, so turning it on would block every email.
- **The sender is a Gmail address for now,** so Brevo flags its DKIM and DMARC and some emails may land in spam. For reliable delivery, buy a domain, authenticate it under Brevo → Domains, and change `MAIL_FROM` to an address on it.
- **To replace the key** (lost or leaked): generate a new SMTP key in Brevo, update `SMTP_PASS` in Vercel, redeploy, then delete the old key in Brevo.
- **If emails stop:** Brevo → Transactional → Logs shows each send and why one failed. Vercel's runtime logs show `[mail] send failed:` with the reason.

### WhatsApp (Meta Cloud API)

Automations ("when X happens, send template Y"), broadcasts and one-click sends go out through the WhatsApp Cloud API from a Meta app. Messages are queued as `whatsapp.send` jobs and sent by the cron job above, so they leave within about 10 minutes. Without `WHATSAPP_ACCESS_TOKEN`, messages are only logged, marked failed.

**What's set up**

| | |
| --- | --- |
| Meta app | "Webdose CRM" at [developers.facebook.com](https://developers.facebook.com/apps), type Business, in the **WebDose** business portfolio |
| Number | Meta's free test number `+1 555 645 5211` (Phone Number ID `1448124175060133`). It can message only the up-to-5 recipients verified under WhatsApp → Step 1. Try it out |
| Token | System user **webdose-crm-api** (Business settings → Users → System users), assigned the app and the WhatsApp account with full control. Token never expires; permissions `whatsapp_business_messaging`, `whatsapp_business_management` |
| Webhook | `https://geeky-ash-crm.vercel.app/api/webhooks/whatsapp`, field `messages`, so replies and delivery receipts reach the CRM. Set in the app under Webhooks, product **Whatsapp Business Account**. The WhatsApp account must also be linked to the app (`POST /<WABA id>/subscribed_apps` with the token); the dashboard doesn't do this, and without it Meta sends nothing |

| Vercel setting (Production) | Value |
| --- | --- |
| `WHATSAPP_ACCESS_TOKEN` | the system user's token, stored as *sensitive* |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | `1185392170911197` (lets admins import approved templates) |
| `META_APP_SECRET` | App settings → Basic → App secret, stored as *sensitive*; webhooks without a valid signature are refused |
| `META_VERIFY_TOKEN` | a random string we made up; the same value is entered as the webhook's "Verify token" in Meta |

In the CRM, each company enters its own **Phone Number ID** under **AI Assistant → Setup**; one number can belong to only one company. Real values live in the git-ignored `.env.vercel.local`, never in the repository.

- **Templates must be approved by Meta first.** Create them in WhatsApp Manager (or import approved ones in the CRM), then pick them in automations. Business-started messages can only use approved templates; free text works only within 24 hours of the customer's last message.
- **Moving to your real number:** in the app, WhatsApp → Step 2. Production setup: add a number that isn't on the WhatsApp app, verify it by SMS, and add a payment method. Then put the new Phone Number ID into AI Assistant → Setup. Business verification (Step 3) raises the daily limit beyond about 250 customers.
- **Costs:** the test number is free. A real number is billed by Meta per message, by type (marketing, utility, authentication); replies within 24 hours of a customer's message are free.
- **To replace the token** (lost or leaked): System users → webdose-crm-api → Revoke tokens, generate a new one, update `WHATSAPP_ACCESS_TOKEN` in Vercel and redeploy.
- **If messages fail:** AI Assistant → Automation lists each message with Meta's error. The usual causes are a recipient not on the test list, a template name or language that doesn't match Meta's exactly, or an expired token.

## How multi-company works

- **One database, every business row tagged with `organizationId`.** A person (`User`) can belong to several companies through `Membership`, which holds their role there.
- **The session names the current company** (`{ sub, org, tv }`). Every request re-reads the membership, so removing someone or changing their role takes effect immediately. People in several companies switch from the sidebar.
- **`auth.db` is scoped to the current company.** `tenantDb(orgId)` adds `organizationId` to every read, update and delete, forces it on every create, and refuses to move a record to another company. Use `auth.db` for all business data. Rules:
  - write foreign keys as ids (`assignedToId`), not `connect`;
  - nested creates pass `organizationId` themselves (TypeScript requires it);
  - raw SQL is not scoped, so filter by organization id by hand;
  - use the root `db` only for things that cross companies: sign-in, sign-up, invitations, the company switcher and the worker.
- **What a person sees** = their role's permissions ∩ the company's plan ∩ the modules the company switched on.
- **Plans** (`src/lib/plans.ts`): Trial (14 days, everything), Starter, Growth, Enterprise. They limit seats and modules. Set your own prices there; plan changes are made by a platform admin (there is no online subscription checkout).

## Layout

```
prisma/schema.prisma        data model (Decimal money, @db.Date dates, organizationId everywhere)
prisma/migrations/          migration history; never use `db push` in production
src/middleware.ts           session check, CSRF origin check, security headers, landing rewrite
public/landing/             the public landing page (static HTML with its own design kit)
src/lib/tenant-db.ts        company-scoped Prisma client
src/lib/auth.ts             getAuth / requirePermission / requireModuleApi / requireModule
src/lib/orgs.ts             createOrganization: applies an industry template
src/lib/templates.ts        the four industry templates
src/lib/plans.ts            plans, seat limits, modules per plan
src/lib/permissions.ts      role → permission map (the only place access rules live)
src/lib/modules.ts          sidebar modules and their permissions
src/lib/custom-fields.ts    validation of company-defined fields
src/lib/terminology.ts      per-company names for leads, clients, projects, tasks
src/lib/tax.ts              GST (CGST+SGST / IGST), VAT, sales tax; exact decimals
src/lib/numbering.ts        atomic invoice/quotation/receipt numbers per company and year
src/lib/api.ts              route() wrapper, { ok, data } envelope, error mapping
src/lib/jobs.ts             Postgres job queue (scheduleJob, cancelJob)
src/lib/finance.ts          invoices, payments, amounts in words
src/lib/wa-automation.ts    WhatsApp automation rules, template variables, delivery log
src/lib/whatsapp-inbox.ts   inbound WhatsApp: lead intake, AI reply, opt-out
src/lib/assistant.ts        AI replies (Claude or Gemini) with a rule-based fallback
src/lib/meta.ts             Meta Graph API: lead ads, campaign insights, WhatsApp sends
src/lib/mail.ts             outgoing email over SMTP
src/lib/search.ts           global search, permission-aware
src/lib/leads/score.ts      lead score with readable reasons
src/lib/reports.ts          report definitions
src/app/(app)/              signed-in pages, one folder per module
src/app/(app)/settings/     company, team, pipeline, fields, modules, plan
src/app/api/                route handlers
src/worker/                 job runner and handlers (loops over companies)
tests/                      node:test unit tests
```

## Conventions

- **Access:** check permissions (`requirePermission('leads.edit')`, or `requireModuleApi('/leads')` which also checks plan and module switch), never role names.
- **API:** wrap handlers in `route()`, validate input with Zod via `parseBody()`, throw `HttpError` for expected failures. Responses are `{ ok: true, data }` or `{ ok: false, error, details? }`.
- **Wording:** never hard-code "Lead" or "Client" in the UI; use `org.terms` (`terms.lead.many`, ...).
- **Money:** Prisma `Decimal` only. Pass amounts as strings; show them with `formatMoney(value, org.currency, org.country)`; use `tax.ts` for tax.
- **Dates:** calendar days are `@db.Date`, computed in the company's time zone (`today(org.timezone)`).
- **Side effects:** anything slow or scheduled (emails, WhatsApp, reminders) is a job, not a fire-and-forget promise.
- **Audit:** every create/update/delete writes `audit()` with the company id, inside the same transaction.

## Roles

Admin, Sales, Project Manager, Developer, HR, Finance, Ads Manager, Client. A person can hold a different role in each company they belong to. Client logins do not use a paid seat.
