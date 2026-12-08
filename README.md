# CRM

All-in-one CRM: leads and Meta ads, sales targets, clients, projects and tasks, team/client chat, HR and attendance, GST quotations, invoices and payments.

This is the scaffold. Sign-in, roles, the full data model, the background worker and the **Leads** module work end to end; the other modules are placeholders that list what they will do (see `src/lib/modules.ts`). The analysis of the earlier `smartindia-crm` codebase this replaces is in [REPO_ANALYSIS.md](REPO_ANALYSIS.md).

## Stack

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · PostgreSQL · Prisma 6 · Zod · jose (sessions) · bcrypt.

## Getting started

Needs Node.js 20+ and PostgreSQL 14+ (or Docker).

```bash
npm install
cp .env.example .env          # set DATABASE_URL, AUTH_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
npx prisma migrate deploy     # create tables
npm run db:seed               # first admin + default settings
npm run dev                   # http://localhost:3000
npm run worker                # background jobs, in a second terminal
```

With Docker: `docker compose up --build` (Postgres, web and worker).

| Script | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `start` | Production build and server |
| `npm run worker` | Background job runner (reminders, overdue sweeps) |
| `npm test` | Unit tests |
| `npm run typecheck` | TypeScript check |
| `npm run db:migrate` | Create a new migration after editing `schema.prisma` |
| `npm run db:deploy` | Apply migrations |
| `npm run db:seed` | Idempotent seed |

## Layout

```
prisma/schema.prisma        data model (Decimal money, @db.Date dates, relations not copied names)
prisma/migrations/          migration history; never use `db push` in production
src/middleware.ts           session check, CSRF origin check, security headers
src/lib/permissions.ts      role → permission map (the only place access rules live)
src/lib/modules.ts          sidebar modules, their permissions and roadmap
src/lib/auth.ts             getCurrentUser / requirePermission / requireModule
src/lib/api.ts              route() wrapper, { ok, data } envelope, error mapping
src/lib/jobs.ts             Postgres job queue (scheduleJob, cancelJob)
src/lib/gst.ts              GST totals (CGST+SGST / IGST), exact decimal maths
src/lib/numbering.ts        atomic invoice/quotation/receipt numbers per financial year
src/lib/settings-defaults.ts business rules editable at runtime (Setting table)
src/app/(app)/              signed-in pages, one folder per module
src/app/api/                route handlers
src/worker/                 job runner and handlers
tests/                      node:test unit tests
```

## Conventions

- **Access:** check permissions (`requirePermission('leads.edit')`), never role names. Change what a role can do in `permissions.ts`.
- **API:** wrap handlers in `route()`, validate input with Zod via `parseBody()`, throw `HttpError` for expected failures. Responses are `{ ok: true, data }` or `{ ok: false, error, details? }`.
- **Money:** Prisma `Decimal` only. Pass amounts as strings; use `gst.ts` for tax.
- **Dates:** calendar days are `@db.Date` in India time (`dates.ts`).
- **Side effects:** anything slow or scheduled (emails, WhatsApp, reminders) is a job, not a fire-and-forget promise.
- **Audit:** every create/update/delete writes `audit()` inside the same transaction.

## Roles

Super Admin, Sales, Project Manager, Developer, HR Manager, Finance Officer, Ads Manager, Client. Project Manager is a real role (not inferred from a job title).
