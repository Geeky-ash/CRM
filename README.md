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

**Status:** sign-up, invitations, company switching, settings, permissions, the background worker and the **Leads** module work end to end. The other modules are placeholders that list what they will do (see `src/lib/modules.ts`). The analysis of the earlier `smartindia-crm` codebase this replaces is in [REPO_ANALYSIS.md](REPO_ANALYSIS.md).

## Stack

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · PostgreSQL · Prisma 6 · Zod · jose (sessions) · bcrypt.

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

With Docker: `docker compose up --build` (Postgres, web and worker).

| Script | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `start` | Production build and server |
| `npm run worker` | Background job runner (reminders, overdue sweeps) |
| `npm test` | Unit tests |
| `npm run smoke` | End-to-end checks against a running app (`SMOKE_URL`, default `http://localhost:3000`); use a test database |
| `npm run typecheck` | TypeScript check |
| `npm run db:migrate` | Create a new migration after editing `schema.prisma` |
| `npm run db:deploy` | Apply migrations |
| `npm run db:seed` | Optional first company for self-hosting |

## How multi-company works

- **One database, every business row tagged with `organizationId`.** A person (`User`) can belong to several companies through `Membership`, which holds their role there.
- **The session names the current company** (`{ sub, org, tv }`). Every request re-reads the membership, so removing someone or changing their role takes effect immediately. People in several companies switch from the sidebar.
- **`auth.db` is scoped to the current company.** `tenantDb(orgId)` adds `organizationId` to every read, update and delete, forces it on every create, and refuses to move a record to another company. Use `auth.db` for all business data. Rules:
  - write foreign keys as ids (`assignedToId`), not `connect`;
  - nested creates pass `organizationId` themselves (TypeScript requires it);
  - raw SQL is not scoped, so filter by organization id by hand;
  - use the root `db` only for things that cross companies: sign-in, sign-up, invitations, the company switcher and the worker.
- **What a person sees** = their role's permissions ∩ the company's plan ∩ the modules the company switched on.
- **Plans** (`src/lib/plans.ts`): Trial (14 days, everything), Starter, Growth, Enterprise. They limit seats and modules. Prices are placeholders, and there is no online payment yet.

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
src/lib/modules.ts          sidebar modules, their permissions and roadmap
src/lib/custom-fields.ts    validation of company-defined fields
src/lib/terminology.ts      per-company names for leads, clients, projects, tasks
src/lib/tax.ts              GST (CGST+SGST / IGST), VAT, sales tax; exact decimals
src/lib/numbering.ts        atomic invoice/quotation/receipt numbers per company and year
src/lib/api.ts              route() wrapper, { ok, data } envelope, error mapping
src/lib/jobs.ts             Postgres job queue (scheduleJob, cancelJob)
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
