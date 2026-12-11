# Admin guide

For the person who runs the CRM inside a company (role **Admin**). New to the app? The
[Getting started guide](GETTING_STARTED.md) walks through the first day and the daily routine.

## Getting started (first hour)

1. **Settings → Company**: legal name, address, GSTIN/VAT number and state code (decides CGST+SGST
   vs IGST on invoices), logo, brand colour, time zone, currency.
2. **Settings → Pipeline**: rename or reorder stages; set each stage's win probability (drives the
   forecast and lead score).
3. **Settings → Custom fields**: add the fields your team asks for; tick "show in list" for key ones.
4. **Settings → Team**: invite people with a role. Each role sees only what it needs:

| Role | Sees |
|---|---|
| Admin | Everything, settings, audit log |
| Sales | Own leads, quotations, targets, WhatsApp inbox |
| Project Manager | Clients, projects, tasks, milestones |
| Developer | Projects and tasks assigned to them |
| HR | Attendance, leave approvals, directory |
| Finance | Invoices, payments, cashbook, purchases, reports |
| Ads Manager | Meta Ads, all leads, assignment |
| Client | Only their portal and their project chat rooms (uses no seat) |

5. **Leads → Import**: bring in your existing spreadsheet (CSV). Duplicates are skipped.
6. **Finance → Catalogue**: add products/services with HSN/SAC and tax rate for quick invoicing.

## Everyday tasks

- **Someone forgot their password:** they use "Forgot?" on the sign-in page. If email is not set up,
  Settings → Team → **Reset link** and send it to them (works once, for an hour).
- **Someone left:** Settings → Team → **Disable**. They are signed out at once; their records stay.
- **Reassign leads:** open the lead and change the Owner drop-down at the top.
- **Give a client portal access:** open the client → **Portal login** → send the link.
- **Approve leave:** HR → Team.
- **Record a payment:** open the invoice → Record payment. The receipt number and the cashbook entry
  are created automatically.

## WhatsApp automation

1. AI Assistant → Setup: enter the WhatsApp phone number id; switch auto-reply on or off.
2. AI Assistant → Service catalogue: list what you sell with starting prices. The assistant only
   quotes from this list and hands over to a person when asked or unsure.
3. AI Assistant → WhatsApp automation: add your approved templates (same name as in Meta), map each
   `{{1}}`, `{{2}}` to a value (contact name, invoice number, amount...), then add rules such as:
   - New lead arrives → welcome message
   - Follow-up is due → reminder to the customer
   - Invoice issued / overdue → payment reminder with the balance
   - Payment received → thank-you with the receipt number
   - Milestone delivered → "ready for your review"
4. Broadcasts send one template to a filtered list (stage, source, quality). People who replied
   STOP are always skipped.

Every message, sent or failed, is in the log with the reason.

## Data and privacy

- Reports → Audit log records who changed what and when (export as CSV).
- Leads → Export CSV gives you all your leads at any time.
- Removing a company's data entirely is done by the platform operator.
