# smartindia-crm — full repository analysis

Source: https://github.com/ketanaryan/smartindia-crm (latest commit `7dc2ca3`, 30 commits read).
Size: about 25,000 lines of TypeScript/TSX, 57 API route files, 30 Prisma models.

---

## 1. What the product is

An all-in-one CRM for SMARTINDIA, a software/digital services company in India. It covers the whole path from an ad to getting paid:

```
Meta ad / WhatsApp / website chat  →  Lead (auto-assigned to a sales rep)
  →  follow-up, call notes, quotation  →  Won  →  1-click convert
  →  Client + Project + 3 milestones + 40% advance GST invoice + 2 chat rooms
  →  tasks to developers (manual or AI-planned)  →  progress shared with client
  →  project Completed  →  final invoice auto-generated  →  payments recorded  →  closed
```

Alongside that: HR (attendance, leave, breaks), sales targets and incentives, a "MyBillBook"-style ledger (cashbook, parties, items, purchase bills), team chat, a client portal, an AI website chatbot, and WhatsApp two-way chat.

The original brief is in `docs/All_in_One_CRM_Requirements.pdf` (12 sections, see §9 for how the code measures up). `docs/Technical_Architecture_Specification.pdf` describes a bigger target architecture than what was built (see §8).

---

## 2. Tech stack

| Layer | Choice |
| --- | --- |
| Framework | **Next.js 15** (App Router, API route handlers, `output: 'standalone'`) |
| UI | **React 19**, **Tailwind CSS 4**, `lucide-react` icons, hand-made SVG charts, `canvas-confetti` |
| Language | TypeScript 5.9 |
| Database | **PostgreSQL** via **Prisma 6.19.3** (pinned) |
| Auth | Custom: HMAC-SHA256 signed cookie (`smartindia_session`), `bcryptjs` hashes |
| AI | One wrapper (`src/lib/ai.ts`) over **Gemini** (default), **OpenAI-compatible** (OpenAI/Groq/OpenRouter) or **Anthropic Claude**; JSON-schema structured output only |
| Email | **Resend** |
| Messaging | **WhatsApp Business Cloud API**, **Meta Lead Ads** webhooks + Graph API |
| Files | S3 / MinIO / Cloudflare R2, falls back to local `./uploads` (10 MB cap) |
| Realtime | Server-Sent Events (`/api/events/stream`) fed by an in-process `EventEmitter` |
| PWA | `manifest.webmanifest`, `sw.js`, icons |
| Tests | Node's built-in `node:test` run through `tsx` |
| Deploy | Multi-stage Dockerfile (node:20-alpine), Coolify, `TZ=Asia/Kolkata` |

Leftovers from an earlier Vite version still sit in the repo and are not used: `vite.config.ts`, `index.html`, `src/main.tsx`, `src/vite-env.d.ts`, and the `vite`/`@vitejs/plugin-react`/`@tailwindcss/vite` deps. `src/data/mockData.ts` (956 lines) is only used for one constant (`INITIAL_FIELD_MAPPINGS`).

---

## 3. Folder layout

```
prisma/
  schema.prisma        30 models, 1 enum (Role)
  seed.ts              creates first admin from ADMIN_EMAIL/PASSWORD; demo data only if SEED_DEMO_DATA=true
  sample-packages.ts   example service packages
src/
  app/
    page.tsx           renders <App/> (the whole CRM is one client-side page)
    layout.tsx         fonts, CrmProvider, PWA register
    chat/page.tsx      public website chatbot (embeddable via iframe)
    reset-password/    self-serve password reset page
    privacy-policy/    needed for Meta app "Live" mode
    api/**/route.ts    all backend endpoints (§6)
  App.tsx              shell: Navbar + Sidebar + module switched by `activeTab`
  context/CrmContext.tsx  762-line global store: session, all lists, all mutations, SSE
  components/
    modules/           one per sidebar tab (Leads, Projects, Finance, HR, Chat, ...)
    modules/dashboards/ one dashboard per role
    modals/            New lead/task/quote/client/employee/milestone, payments, leave, invoice print, settings, AI task planner
    layout/            Navbar (notifications, status, command bar), Sidebar (role → tabs)
    public/VisitorChat.tsx  website chat widget
  lib/                 business logic and helpers (§7)
  middleware.ts        API cookie gate, CSRF origin check, security headers
  types/index.ts       front-end types
tests/
  unit.test.ts         chatbot, sessions, rate limit, passwords, file keys
  api.test.ts          end-to-end against a built server + DB
Dockerfile, docker-entrypoint.sh   build, then on start: prisma db push → seed → node server.js
LAUNCH.md             go-live guide for Meta leads and WhatsApp
```

Note: the UI does **not** use Next.js routing per module. Navigation is a `activeTab` string in context (synced to URL/scroll), and `CrmContext` fetches every list the role may see on login.

---

## 4. Roles and access

The DB has 7 roles in `enum Role`: `ADMIN, HR, SALES, DEVELOPER, FINANCE, ADS_MANAGER, CLIENT`.
**Project Manager is not a DB role**: it is a `DEVELOPER` whose `designation` matches `/pm|project manager|lead technical pm|delivery manager/i` (`src/lib/roles.ts`).

| Display role | Stored as | Sidebar tabs |
| --- | --- | --- |
| Super Admin | ADMIN | everything: dashboard, AI assistant, WhatsApp, Meta, leads, clients, projects, chat, HR, finance, reports |
| Sales Lead | SALES | dashboard, AI assistant, WhatsApp, leads, clients, projects, finance, chat |
| Project Manager | DEVELOPER + PM designation | dashboard, Meta, projects, leads, clients, chat, HR |
| Developer | DEVELOPER | dashboard (My Work), projects, chat, HR |
| HR Manager | HR | dashboard, Meta, HR, clients, chat |
| Finance Officer | FINANCE | dashboard, finance, clients, projects, chat, reports |
| Ads Manager | ADS_MANAGER | dashboard, Meta, leads, chat |
| Client | CLIENT | client portal, support chat |

Server-side rules worth knowing:

- `requireRole([...])` **always lets ADMIN through**, so `requireRole([Role.DEVELOPER])` means "admin or developer". PM-only actions then check `isProjectManager()` inside the handler.
- Leads: SALES see only leads assigned to them; ADMIN, ADS_MANAGER and PMs see all; HR/FINANCE/plain developers get 403 (`lead-access.ts`). Sales reps cannot reassign leads.
- Money (`canSeeMoney`): hidden from Ads Manager and non-PM developers.
- Ad spend (`canViewAdSpend`): Admin, HR, Ads Manager, PM.
- Chat (`chat-access.ts`): DMs only to the two people; team channels (no project) to all staff; project channels to admins, PMs and anyone with a task on that project; clients only see the client-visible room of their own project.
- Every request re-reads the user from the DB, so disabling or re-roling someone takes effect immediately.

---

## 5. Data model (Prisma)

Grouped as in the schema. Money is stored as `Float`; many dates are `String` (`YYYY-MM-DD`).

**Users and audit**
- `User` — email, bcrypt password, role, designation, department, `status` (ACTIVE/disabled), `workStatus` (ACTIVE / LUNCH_BREAK / AWAY / IN_MEETING / OFFLINE).
- `AuditLog` — who, action (CREATE/UPDATE/DELETE/CONVERT/STATUS_CHANGE), entity, details, IP, pre/post JSON.
- `Department` — *seeded only, not used by the app.*

**HR**
- `EmployeeProfile` — PAN, reporting manager, join date, leave balances (casual 12, sick 8, earned 15).
- `AttendanceLog` — one per user per day; check-in/out, hours, exception (On Time / Late Arrival after 09:15 / Half-Day under 4.5 h / Missing Checkout).
- `LeaveRequest` — Casual / Sick / Earned / 2-Hour Permission; Pending → Approved/Rejected.
- `BreakLog` — lunch/away periods.
- `PermissionRequest` — *seeded only; short permissions are done as a leave type instead.*

**Marketing and leads**
- `MetaAccount`, `AdCampaign` — spend, budget, impressions, clicks, leads, CPL, CTR.
- `Lead` — contact, source, campaign, requirements, `dealValue`, `stage` (New Lead → Contacted → Requirement Gathering → Proposal Sent → Negotiation → Won / Lost), assignee, `quality` (Hot/Warm/Cold/Junk), `leadgenId` (unique, dedupes Meta), WhatsApp fields (`waId`, `whatsappAiPaused`, `whatsappOptOut`, `lastInboundAt`), conversion links, `wonAt`, share/export/opened timestamps, `adTime`.
- `LeadActivity` — call notes, stage changes, system notes.
- `FollowUp` — *model exists but no API creates follow-ups; only `Lead.nextFollowUp` is set.*
- `SalesTarget` — per user, DAILY/WEEKLY/MONTHLY with period key, target amount/deals, incentive %, who set it.
- `IncentiveRecord` — PENDING → APPROVED → PAID.

**Clients and delivery**
- `Client` — company, SPOC, GSTIN, address, portal login link (`portalUserId`), domain purchase/renewal dates, CRM package, contract value.
- `RequirementForm` — scope, specs, tech stack, budget, target date, attachments (client portal submits these).
- `Project` — denormalised client fields, budget, invoiced/paid, health, status, progress, `finalInvoiceGenerated` lock.
- `Milestone` — amount, status (Pending / In Progress / Delivered / Paid), % complete.
- `Task` — assignee, priority (Urgent/High/Medium/Low), status (Pending / In Progress / Review / Completed), deadline, estimated vs actual hours.

**Chat**
- `ChatChannel` — internal or client, project link, DM flag and member ids, `isClientVisible`.
- `Message` — threads (`parentId`), reactions (JSON), mentions, attachment, edit/delete timestamps.
- `ChannelRead` — per-user last-read marker for unread counts.

**Finance**
- `Quotation` → `Invoice` (with `InvoiceItem`, HSN/SAC `998314`), `Payment`. GST as CGST+SGST or IGST, default 18%. Invoice status Draft / Sent / Partially Paid / Paid / Overdue. Numbers like `SMART/2026-27/0001` and `SMART/2026-27/QT-0001` (Indian financial year).
- MyBillBook: `DailyTransaction` (cashbook: expense/income/payment in/out), `BillBookParty` (customers/vendors with opening balance), `BillBookItem` (catalogue, optional stock), `PurchaseBill` + `PurchaseBillItem` + `PurchasePayment`.

**Notifications, AI, WhatsApp**
- `Notification` — per user or broadcast (`userId` null), with a target tab.
- `ReminderSchedule` — *seeded only; nothing schedules or sends reminders.*
- `ServicePackage` — name, price (null = quote later), features, delivery time; the AI may only quote these.
- `ChatInquiry` — website chat transcript held server-side; its random id is the visitor's session.
- `WhatsAppMessage` — IN/OUT, Meta message id, delivery status.

---

## 6. API endpoints

All return `{ success, data }` or `{ success: false, error }`. Roles shown are the guard; ADMIN is always allowed.

**Auth** (public): `POST /api/auth/login`, `logout`, `forgot-password`, `reset-password`; `GET /api/auth/me`.
**Public**: `GET|POST /api/public/chat` (website bot), `POST /api/public/inquiry` (contact form), `GET /api/health`.
**Webhooks** (signature-checked with `META_APP_SECRET`): `GET|POST /api/webhooks/meta`, `GET|POST /api/webhooks/whatsapp`.

| Area | Endpoints | Who |
| --- | --- | --- |
| Users | `GET/POST /api/users`, `PATCH/DELETE /api/users/[id]` | Admin |
| Dashboard | `GET /api/dashboard` | staff |
| Leads | `GET/POST /api/leads`, `GET/PATCH/DELETE /api/leads/[id]`, `POST /api/leads/[id]/convert`, `POST /api/leads/export`, `GET/POST/PATCH /api/leads/[id]/whatsapp` | Sales, PM, Ads (varies) |
| Meta | `GET/PATCH /api/meta`, `POST /api/meta/sync` | signed in |
| WhatsApp inbox | `GET /api/whatsapp` | Sales |
| Inquiries | `GET /api/inquiries` | Sales |
| Packages | `GET/POST /api/packages`, `PATCH/DELETE /api/packages/[id]` | Sales manage, staff read |
| Clients | `GET/POST/PATCH /api/clients`, `POST /api/clients/[id]/portal` (create portal login) | various / Admin |
| Requirements | `POST /api/requirements` | signed in (client) |
| Projects | `GET/POST /api/projects`, `GET/PATCH /api/projects/[id]`, milestones `POST`/`PATCH`, tasks `POST`/`PATCH` | Admin, PM, developer |
| AI tasks | `POST /api/ai/tasks/plan`, `POST /api/ai/tasks/apply` | Admin or PM |
| Chat | `GET/POST/PATCH/DELETE /api/chat` | signed in |
| Realtime | `GET /api/events/stream` (SSE) | signed in |
| Storage | `POST /api/storage/upload`, `GET /api/storage/file?key=` | signed in |
| HR | `/api/hr/attendance`, `/api/hr/employees`, `/api/hr/leaves` | staff / HR |
| Team | `/api/team/status`, `/api/team/breaks`, `/api/team/developers` | staff |
| Sales | `/api/sales/targets`, `/api/sales/incentives` | Admin, Sales, HR, Finance |
| Finance | `invoices` (+ `payments`, `reminder`), `quotations` (+ `convert`), `items`, `parties`, `purchases`, `transactions`, `reports` | Admin, Finance (some Sales) |
| Other | `/api/notifications`, `/api/audit-logs`, `/api/company` | various |

---

## 7. Key business logic (`src/lib`)

- **Lead auto-assignment** — `leastLoadedSalesRep()`: the active SALES user with the fewest open (not Won/Lost) leads.
- **Meta lead ingestion** (`webhooks/meta`) — verify signature → for each `leadgen` event skip if `leadgenId` exists → fetch form answers from Graph API → map `full_name/email/phone_number/company_name`, keep other answers as requirements → match a package name → create lead, bump campaign lead count and CPL → notify rep + admins → audit → email → WhatsApp welcome template in the background.
- **Lead conversion** (`leads/[id]/convert`, one transaction) — needs deal value and email. Finds or creates Client by email, creates Project (target +2 months, progress 10%), **3 milestones split 40% / 35% / 25%**, one onboarding task, a **40% advance invoice + 18% GST**, an internal and a client chat room, marks lead Won, audit + notification.
- **Project completion** (`projects/[id]` PATCH) — when status becomes Completed and some budget is unbilled and `finalInvoiceGenerated` is false, it creates the final invoice once.
- **Invoices** — status is set to Overdue when read past due date; payments update `amountPaid`/`balanceDue`/status; "reminder" builds a WhatsApp click-to-chat link and counts it (nothing is sent automatically).
- **Website chatbot** (`assistant.ts`, `public/chat`) — server holds the transcript; AI returns JSON (`reply`, name, email, phone, package, requirements, budget, timeline, `needsHuman`). First time a contact detail appears, a lead is created and assigned; later turns update it while it is still "New Lead". Without an AI key, `scripted-assistant.ts` gives rule-based replies (handles Hinglish). Limits: 20 msgs / 10 min per IP, `CHAT_DAILY_LIMIT` site-wide, 30 per chat.
- **WhatsApp** (`whatsapp.ts`) — incoming messages saved on the lead (creates a lead for click-to-WhatsApp ads), stage New Lead → Contacted, STOP/START opt-out, 24-hour free-text window, AI auto-reply debounced 4 s and serialised per lead, staff reply pauses AI.
- **AI task planner** — sends project scope, milestones, existing tasks and each developer's open hours; model proposes up to 12 tasks with assignee and reason; nothing is saved until a PM/admin approves (`apply`).
- **Notifications** — rows in `Notification`; pushed live over SSE; email via Resend for new inquiries, task assignment, account credentials (sends a set-password link, not the password), password reset (15-min token tied to the current hash).
- **Sales targets** — daily/weekly(ISO)/monthly periods; achievement from leads with `wonAt` in range; reps cannot overwrite targets set by Admin/HR.
- **Attendance** — one punch toggles in/out; late after 09:15; half-day under 4.5 h; check-out closes any open break.
- **Numbering** — reads all numbers with the FY prefix and takes max + 1.
- **CSV export** — formula-injection safe cells.

Security already in place: HMAC session cookie (fails closed in production without a 32+ char secret), bcrypt, server-side RBAC on every route, cookie-presence gate + same-origin check for writes in `middleware.ts`, CSP `frame-ancestors`, HSTS, nosniff, Meta signature verification, rate limits, file keys scoped to uploader id, timing-safe compares.

---

## 8. Architecture doc vs what was built

| Spec says | Code does |
| --- | --- |
| Socket.io container for chat | SSE from the same Next.js process |
| BullMQ + Redis workers, scheduled Meta sync, email/WhatsApp queues | No queue or scheduler; `after()` / fire-and-forget promises; Meta sync is a manual button |
| Redis cache/rate limit | In-memory `Map` rate limits |
| MinIO object store | Optional S3/MinIO, else local disk |
| Traefik + Coolify | Coolify-ready Dockerfile |
| Migrations | `prisma db push` on every container start (no migration history) |

Consequence: **run one instance only**. Realtime events, rate limits and WhatsApp reply ordering live in memory and break with more than one replica or on restart.

---

## 9. Requirements coverage

| # | Requirement | Status |
| --- | --- | --- |
| 01 | Executive dashboard, date filters, department alerts | Done (role dashboards, charts, funnel) |
| 02 | Meta Ads: webhook leads, campaign metrics, dedupe, sync errors | Mostly done. Pause/resume only changes CRM, not Meta. Field mapping not saved. Token reconnection is manual env change |
| 03 | Leads, auto-assign, stages, follow-ups, overdue alerts, conversion | Partly. Stages differ from brief. **No follow-up scheduling or overdue follow-up alerts** (`FollowUp` model unused) |
| 04 | Individual/team targets, daily/weekly/monthly | Done (targets + incentives) |
| 05 | Client requirements with forms, attachments, approvals | Partly. Form + attachments exist; revisions/approval workflow is thin |
| 06 | Projects, tasks, milestones, statuses, overdue task alerts | Done except **no automatic overdue task reminders** |
| 07 | Internal vs client groups, attachments, history | Done (DMs, threads, reactions, mentions, edit/delete, unread) |
| 08 | HR profiles, attendance, leave, permissions, balances | Done; short permissions via leave type; departments are free text |
| 09 | Notifications + **configurable reminder schedules** | Notifications done; **reminder schedules not built** |
| 10 | Quotations, invoices, partial payments, receipts | Done (print modal, GST, advance/milestone/final) |
| 11 | Final invoice on completion, auto reminders until paid | Final invoice done; **reminders are manual click-to-chat links** |
| 12 | Reports with export, RBAC, audit logs, **backups** | Reports/audit/CSV done; **no backup mechanism** in repo |

---

## 10. Problems and risks to fix when we build ours

1. **No scheduler/worker.** Follow-ups, overdue tasks, invoice reminders, domain renewals and Meta sync all need a cron/queue. Add one (BullMQ + Redis, or pg-boss on Postgres).
2. **`prisma db push` in production.** Use `prisma migrate deploy` with checked-in migrations.
3. **Single-instance only** (in-memory bus and rate limits). Use Redis pub/sub or Postgres LISTEN/NOTIFY.
4. **Money as `Float`.** Use `Decimal` (or integer paise) for GST-correct totals.
5. **Dates as strings** in many tables; use `DateTime`/`@db.Date`.
6. **Project Manager inferred by regex on designation.** Make it a real role or permission.
7. **Heavy denormalisation** (`assignedToName`, `clientName`, `clientCompany`...) goes stale when names change.
8. **Invoice number race**: max+1 read then insert; two parallel invoices can collide (the unique index will reject one). Use a sequence/counter row.
9. **Hard-coded business rules**: 40/35/25 split, "Digital Delivery Engine" title, CGST_SGST always (no IGST by state), shift 09:15, leave quotas, `accountManager` default "Ananya Roy". Move to settings.
10. **One giant `CrmContext`** loads every list on login; no pagination; one page with tab switching. Split by route/module and fetch per page.
11. **Unused models**: `FollowUp`, `ReminderSchedule`, `PermissionRequest`, `Department`.
12. **Dead Vite files** and a 956-line `mockData.ts`.
13. README is out of date ("file uploads are not supported" — they now are).
14. Lead stages differ from the brief (no "Follow-up" / "Quotation Sent" names).

---

## 11. Environment variables

`DATABASE_URL`, `NEXTAUTH_SECRET` (32+ chars, required in prod), `NEXTAUTH_URL`, `ADMIN_EMAIL/PASSWORD/NAME`, `SEED_DEMO_DATA`;
AI: `GEMINI_API_KEY`/`GEMINI_MODEL` or `OPENAI_API_KEY`/`OPENAI_MODEL`/`OPENAI_BASE_URL` or `ANTHROPIC_API_KEY`/`ANTHROPIC_MODEL`, `CHAT_DAILY_LIMIT`, `CHAT_EMBED_ORIGINS`;
Company: `COMPANY_NAME/ADDRESS/GSTIN/PAN/BANK_*`;
Email: `RESEND_API_KEY`, `EMAIL_FROM`;
Meta: `META_APP_SECRET`, `META_VERIFY_TOKEN`, `META_ACCESS_TOKEN`, `META_AD_ACCOUNT_ID`, `META_GRAPH_VERSION`;
WhatsApp: `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_WELCOME_TEMPLATE`, `WHATSAPP_TEMPLATE_LANG`, `WHATSAPP_TEMPLATE_HAS_NAME/HAS_PACKAGE`, `WHATSAPP_DEFAULT_COUNTRY_CODE`, `WHATSAPP_AI_AUTOREPLY`, `WHATSAPP_AI_DAILY_LIMIT`;
Storage: `S3_ENDPOINT/BUCKET/ACCESS_KEY/SECRET_KEY/REGION`.

---

## 12. Running it

```
npm install
cp .env.example .env      # DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD
npx prisma db push
npm run prisma:seed
npm run dev               # http://localhost:3000
npm test                  # unit tests
npm run test:api          # builds, then end-to-end tests (needs a DB)
```

Docker: `docker build -t smartindia-crm .` then `docker run -p 3000:3000 --env-file .env smartindia-crm`. Mount a volume on `/app/uploads` if not using S3.

---

## 13. Suggested build order for our CRM

1. Auth + users + roles/permissions (make PM a real role) + audit log.
2. Leads: capture (manual, form, Meta webhook), auto-assign, stages, activities, **follow-ups with reminders**.
3. Clients + requirement forms + file storage.
4. Conversion → project, milestones (configurable split), tasks, client portal.
5. Chat (internal vs client rooms) with realtime that works across instances.
6. Finance: quotations → invoices (Decimal money, safe numbering, IGST/CGST by state), payments, receipts, **scheduled reminders**.
7. HR: attendance, leave, permissions, departments.
8. Sales targets/incentives, dashboards, reports + export.
9. Integrations: WhatsApp Cloud, AI chatbot and task planner, Resend.
10. Ops: migrations, background worker, backups, health checks, tests.
