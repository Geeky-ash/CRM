# How this CRM compares

Checked against the CRMs most companies in India and abroad shortlist: **HubSpot**, **Zoho CRM**,
**Salesforce Sales Cloud**, **Pipedrive**, **Freshsales** and **LeadSquared**. "Built in" means it
ships in this codebase with no add-on or extra subscription.

## Where this CRM is ahead

| Capability | This CRM | Typical in the others |
|---|---|---|
| Leads → client → project → milestone → invoice → payment in one system | Built in | Sales CRMs stop at "deal won"; projects and billing need a second tool (Zoho Projects/Books, HubSpot + QuickBooks) |
| GST invoices (CGST/SGST vs IGST by place of supply, amount in words, HSN/SAC) | Built in | Zoho Books add-on; not native in HubSpot, Pipedrive, Salesforce |
| Quotations that convert to invoices, cashbook, purchases, stock from catalogue | Built in | Separate accounting product |
| Attendance, leave balances, permission hours, team status | Built in | Separate HR product (Zoho People, Keka) |
| Sales targets, leaderboard, incentives that post to the cashbook | Built in | Paid tiers or add-ons |
| WhatsApp inbox with an AI assistant that answers from your price list, pauses when a person steps in, and honours STOP | Built in | Paid marketplace add-ons (Interakt, WATI, Gallabox) |
| WhatsApp automations on 7 business events (new lead, stage change, follow-up due, invoice issued/overdue, payment, milestone delivered) and broadcasts | Built in | Usually needs a separate WhatsApp vendor plus Zapier |
| Website chat widget, website form endpoint, Meta lead ads in real time | Built in | Mostly built in (HubSpot/Freshsales); chat often paid |
| Client portal: progress, approve deliverables, requirement forms, invoices | Built in | Paid tiers (HubSpot Service Hub, Zoho Creator) |
| Internal team chat with project rooms and client rooms | Built in | Slack/Teams integration |
| Multi-company workspaces with industry templates (terms, pipeline, fields) | Built in | One company per account |
| Self-hosted: your data in your own Postgres | Yes (Docker) | SaaS only (except Salesforce/Zoho enterprise options) |

## At parity

- Pipeline list and board views, stages with win probability, weighted forecast
- Custom fields on leads and clients, CSV export
- **CSV import** with header auto-mapping and duplicate skipping (added in this release)
- **Lead score** 0–100 with readable reasons: fit, intent, momentum (added)
- Follow-up reminders, assignment to the least-loaded rep, activity timeline
- **Global search** across leads, clients, projects, tasks, invoices, quotations; `Ctrl/⌘ K` (added)
- **Notification centre** in the header with unread count (added)
- **Today agenda** on the dashboard: your follow-ups and tasks (added)
- Roles and permissions, audit log with export, per-company data isolation
- **Password reset by email**, change password, admin reset links (added)
- Reports with date ranges and CSV export (11 reports across sales, delivery, HR and finance)

## Not included (yet), and what to use meanwhile

| Gap | Note |
|---|---|
| Two-way email sync (Gmail/Outlook inbox in the CRM) | Outgoing system email works over SMTP. Log important emails as notes. |
| Email marketing campaigns / sequences | Use WhatsApp broadcasts and automations, or a mailing tool. |
| Calling / dialer with recording | Phone numbers are click-to-call on mobile; log calls as notes or follow-ups. |
| Native mobile apps | The app is responsive and works on phones in the browser; it can be added to the home screen. |
| Online payment links (Razorpay/Stripe) on invoices | Payments are recorded by staff; a payment-link integration is a contained addition in `src/lib/finance.ts`. |
| Workflow builder for arbitrary rules | The WhatsApp automation rules cover the common business events. |
| Public REST API with API keys | Internal JSON API exists under `/api`; key-based external access is not exposed. |

This document should be updated whenever one of the gaps above is closed.
