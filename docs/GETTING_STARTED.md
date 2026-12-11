# Getting started: a step-by-step guide for a new admin

Written for the owner or manager of an IT company (websites, apps, digital marketing) who is using
the CRM for the first time. Screen and button names in **bold** are the ones you will see in the
app. For deeper administration (roles, custom fields, data export) see the
[Admin guide](ADMIN_GUIDE.md).

---

## Part 1: First-day setup (about 30 minutes, done once by the Admin)

**1. Create your company.** Open the sign-up page (**Create a company account** on the sign-in
page), enter your company name and pick the **IT / digital agency** setup. This gives you a sales
pipeline that already fits an IT business:

New → Contacted → Requirements → Proposal sent → Negotiation → Won / Lost

**2. Fill in company details.** Go to **Settings → Company** and enter your GST number, state and
address. These appear on every quotation and invoice, and the state decides whether GST is split
as CGST + SGST or charged as IGST.

**3. Add your team.** Go to **Settings → Team → Invite someone** and enter each person's email and
role:

| Person in your company | Role to give |
|---|---|
| Business developers / sales | Sales |
| Project managers / team leads | Project Manager |
| Developers, designers, testers | Developer |
| HR person | HR |
| Accountant | Finance |
| Digital marketing person | Ads Manager |

Each person gets a link to set their own password. If email isn't set up on the server, the link
appears on screen: copy it and send it on WhatsApp. Each role only sees what it needs; for
example, developers can't see your finances.

**4. Fit the CRM to how you work** (optional):

- **Settings → Pipeline:** rename stages if you use different words.
- **Settings → Custom fields:** add fields such as "Project type" (Website / App / SEO) or
  "Budget range".
- **Settings → Modules:** switch off anything you don't need, such as Meta Ads, to keep the menu
  simple.

**5. Add your services and prices.**

- **Finance → Catalogue → New item:** for example "Business website, ₹45,000, 18% GST,
  SAC 998314". Quotations and invoices then fill these in with one click.
- **AI Assistant → Service catalogue → New package:** the same services with descriptions. The
  website chatbot answers visitors from this list.

**6. Connect your website.**

- **AI Assistant → Setup:** copy the one-line chat script into your website. Visitors can then
  chat, and anyone who shares a phone number or email becomes a lead automatically.
- **Meta Ads page:** copy the contact-form code, so your website's "Contact us" form also creates
  leads.

**7. Bring in your old leads.** Save your Excel sheet as CSV, then go to **Leads → Import**. It
first shows what will happen (for example "120 new, 8 duplicates skipped"), then imports.

---

## Part 2: The daily routine (10–15 minutes each morning)

**1. Open the Dashboard.** It shows:

- **Your follow-ups today:** who to call.
- **Your open tasks.**
- **Needs attention:** for example, leads that nobody owns.
- The **bell** at the top right holds new alerts, such as a client approving a milestone.

**2. Work on your leads (Leads page).**

- New leads arrive by themselves from the website chat, the contact form, WhatsApp and Meta ads.
  Each one is shared out automatically to the sales person with the fewest open leads.
- The **Score** column shows who to call first. Hover over a score to see why it's high or low.

**3. When you talk to a lead**, open it and:

- Tap the phone number to call, or the WhatsApp button to message them.
- Change the **Stage**, for example to Requirements.
- Add a note of what was discussed.
- Click **Schedule follow-up** for the next call. You'll get a reminder.

**4. Send a proposal.** Go to **Finance → New quotation**, pick the lead and add services from your
catalogue. Print it or save it as a PDF and send it, then move the lead to **Proposal sent**.

**5. Deal won?** Open the lead and click **Convert to client**. This creates the client and a
project in one step. An accepted quotation can then become an invoice with **Make invoice**.

**Tip:** press **Ctrl + K** (⌘ K on a Mac) at any time to search for anything: a lead, client,
invoice or project.

---

## Part 3: Running the project

**1. Set up the project.** Open it under **Projects** and set the project manager and deadline.

**2. Add milestones** with **Add milestone**. For example:

- Design: 30%
- Development: 50%
- Launch: 20%

Each milestone has an amount, which you'll bill later.

**3. Add tasks** and assign them to developers. They update their own task status, and you can see
progress on the project page.

**4. Give your client a login.** Open the client and use **Portal login**. The client can then:

- See project progress.
- **Approve** a finished milestone, or **Ask for changes** with a note.
- Send new requirements.
- See and print their invoices.

This replaces a lot of "what's the status?" calls.

**5. Deliver.** When a milestone is ready, set its status to **Delivered**. The client approves it
in their portal and you get a notification.

**6. Talk to your team in Chat.** Create groups (for example, one per project) or message someone
directly. Type **@name** to alert a colleague.

---

## Part 4: Billing and payments

**1. Bill the client.** Go to **Finance → New invoice**, pick the client and milestone, save it,
then click **Issue invoice**. GST is split automatically: CGST + SGST for a client in your state,
IGST for one in another state.

**2. Record payment.** When money arrives, open the invoice and use **Record payment** with its UPI
or bank reference. A receipt number is created. Part payments are fine; paying more than is due is
refused.

**3. Overdue invoices** are flagged automatically. With WhatsApp connected, the client can get a
reminder.

**4. Record spending.** Use **Purchases** for expenses (hosting, software, freelancers) and the
**Cashbook** for small cash entries.

---

## Part 5: Managing your team

**1. Attendance and leave (HR & Attendance).**

- Staff click **Check in** and **Check out** every day.
- They apply for leave from the same page.
- You approve leave under **Team today**.
- The **Employees** tab is your staff directory.

**2. Sales targets (Sales Targets).** Set a monthly target for each sales person, for example
₹5,00,000 or 5 deals. Their progress updates as deals close.

---

## Part 6: Weekly and monthly review (Reports)

| Question | Report |
|---|---|
| How much did we earn this month? | Invoiced and collected by month |
| Which channel brings the most clients: website, Meta, referrals? | Leads by source |
| How many deals are at each stage? | Open pipeline by stage |
| Who owes us money, and for how long? | Receivables aging |
| What do I give my CA for GST filing? | Sales tax register (GST), downloadable as CSV |
| Who changed what? | Audit log |

---

## Part 7: WhatsApp automation (once WhatsApp is connected)

1. Go to **AI Assistant → WhatsApp automation** and add your Meta-approved message templates with
   **Add a template**.
2. Create rules with **New rule**. For example:
   - **Payment received** → "Thank you, we received ₹20,000"
   - **Invoice issued** → send the invoice amount and due date
   - **New lead arrives** → a welcome message
3. **Broadcasts:** send one message to many leads at once. People who replied STOP are always
   skipped.

Until WhatsApp is connected on the server, rules still run and each message is logged as not
delivered, so you can set everything up in advance. Connection steps are in
[DEPLOYMENT.md](DEPLOYMENT.md).

---

## Common situations

- **Someone forgot their password:** they click **Forgot?** on the sign-in page. Or go to
  **Settings → Team** and use **Reset link** next to their name.
- **An employee leaves:** remove their access in **Settings → Team**, then open each of their leads
  and change the **Owner**.
- **Changing your own name or password:** click your name at the top right.

---

## A simple plan for week one

- **Day 1:** setup (Part 1).
- **Days 2–3:** everyone works their leads in the CRM instead of on paper or in Excel.
- **By the end of the week:** convert your first won deal and create its project and invoice in the
  CRM.

After that it becomes a habit.
