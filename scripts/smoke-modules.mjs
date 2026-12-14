/**
 * End-to-end test of every business module over HTTP, against a running app AND worker on a test
 * database: leads (import, score, web form, search), conversion, projects and the client portal,
 * finance (invoice, payment), WhatsApp automation (logged as not delivered when WhatsApp is not
 * connected), AI assistant (website chat), HR, sales targets, chat, notifications, passwords,
 * reports, and that every page renders. Exits non-zero on any failure.
 *
 *   SMOKE_URL=http://localhost:3000 npm run smoke:modules
 *
 * Sign-ups are rate limited per IP, so run it at most a few times an hour against one server.
 */
import { randomBytes } from 'node:crypto';

const BASE = process.env.SMOKE_URL || 'http://localhost:3000';
const pw = () => randomBytes(12).toString('base64url');
const today = new Date().toISOString().slice(0, 10);
let failures = 0;
const check = (cond, label, extra) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${!cond && extra !== undefined ? '  -> ' + JSON.stringify(extra).slice(0, 400) : ''}`);
  if (!cond) failures++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Client {
  cookie = '';
  async req(method, path, body, headers = {}) {
    const res = await fetch(BASE + path, {
      method,
      redirect: 'manual',
      headers: { ...(this.cookie ? { cookie: this.cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), origin: BASE, ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie?.() ?? []) if (c.startsWith('crm_session=')) this.cookie = c.split(';')[0];
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: res.status, json, text, type: res.headers.get('content-type') ?? '', location: res.headers.get('location') };
  }
  page = async (path) => this.req('GET', path);
}

const run = Date.now().toString(36);
// Addresses that receive email (invitations, portal links, password resets). On a site with email
// switched on, set SMOKE_INBOX=you@gmail.com so they arrive as you+tag@gmail.com instead of
// bouncing off example.test, which hurts the sender's reputation with the email provider.
const inbox = (tag) => (process.env.SMOKE_INBOX ? process.env.SMOKE_INBOX.replace('@', `+${tag}@`) : `${tag}@example.test`);
const A = new Client(); // admin
const C = new Client(); // sales rep
const P = new Client(); // client portal login
const anon = new Client();
const aEmail = inbox(`admin-${run}`);
const cEmail = inbox(`rep-${run}`);
const pEmail = inbox(`buyer-${run}`);
const aPw = pw();
let cPw = pw();

// ---------- Company and team ----------
let r = await A.req('POST', '/api/auth/signup', { companyName: 'Northwind Digital', industry: 'AGENCY', name: 'Asha Admin', email: aEmail, password: aPw });
check(r.status === 201, 'company signs up', r.json);
const me = (await A.req('GET', '/api/auth/me')).json.data;
const slug = me.organization.slug;
r = await A.req('PATCH', '/api/org', { enabledModules: ['dashboard', 'leads', 'marketing', 'sales', 'clients', 'projects', 'chat', 'hr', 'finance', 'reports', 'assistant', 'settings', 'portal'] });
check(r.status === 200, 'every module switched on', r.json);
await A.req('PATCH', '/api/org', { taxSystem: 'GST_IN', taxId: '27AAPFU0939F1ZV', stateCode: '27' });

r = await A.req('POST', '/api/invitations', { email: cEmail, role: 'SALES' });
const cToken = r.json.data?.url?.split('/invite/')[1];
check(r.status === 201 && cToken && typeof r.json.data.emailed === 'boolean', 'sales rep invited (link returned; also emailed when email is set up)', r.json);
r = await C.req('POST', '/api/invitations/accept', { token: cToken, name: 'Chetan Rep', password: cPw });
check(r.status === 200 || r.status === 201, 'rep accepts the invitation', r.json);
const team = (await A.req('GET', '/api/team')).json.data ?? [];
const rep = team.find((m) => m.user.email === cEmail);
check(rep?.role === 'SALES', 'rep is in the team as Sales', team);

// ---------- Leads ----------
r = await A.req('POST', '/api/leads', { name: 'Ravi Kumar', email: pEmail, phone: '9876543210', company: 'Kumar Clinics', source: 'REFERRAL', dealValue: '250000' });
const lead = r.json.data;
check(r.status === 201, 'lead created', r.json);
r = await A.req('POST', `/api/leads/${lead.id}/follow-ups`, { dueAt: new Date(Date.now() + 3600_000).toISOString(), notes: 'Call about the clinic website' });
check(r.status === 201, 'follow-up scheduled', r.json);

const csv = 'Full Name,Mobile,E-mail,Company,Notes,Budget\n"Meera Iyer",9811122233,meera@example.test,Iyer & Co,"Needs an app, urgent",150000\nRavi Again,9876543210,,,"duplicate by phone",\n,9000000000,,,no name,\n';
r = await A.req('POST', '/api/leads/import', { csv, source: 'OTHER', dryRun: true });
check(r.json.data?.wouldCreate === 1 && r.json.data?.skipped === 1 && r.json.data?.errorCount === 1 && r.json.data?.columns?.phone === 'Mobile', 'CSV import check: 1 new, 1 duplicate, 1 error, columns mapped', r.json);
r = await A.req('POST', '/api/leads/import', { csv, source: 'OTHER' });
check(r.json.data?.created === 1, 'CSV import creates the new lead only', r.json);
r = await A.req('POST', '/api/leads/import', { csv, source: 'OTHER' });
check(r.json.data?.created === 0 && r.json.data?.skipped === 2, 'importing the same file again adds nothing', r.json);

r = await anon.req('POST', `/api/public/leads/${slug}`, { name: 'Web Visitor', email: `web-${run}@example.test`, message: 'Quote for SEO please' }, { origin: 'https://some-customer-site.example' });
check(r.status === 200 && r.json.ok, 'website form from another site creates a lead (cross-origin allowed)', r.json);
r = await anon.req('POST', `/api/public/leads/${slug}`, { name: 'Bot', email: 'bot@example.test', website: 'http://spam' }, { origin: 'https://x.example' });
check(r.status === 200, 'honeypot submission is quietly accepted', r.json);
r = await anon.req('POST', `/api/public/leads/${slug}`, { name: 'No contact' }, { origin: 'https://x.example' });
check(r.status === 400, 'website form without email or phone is refused', r.json);
r = await A.req('GET', '/api/leads?pageSize=50');
const names = (r.json.data?.items ?? []).map((l) => l.name);
check(names.includes('Web Visitor') && names.includes('Meera Iyer') && !names.includes('Bot'), 'web-form and imported leads listed, bot not', names);

r = await A.req('GET', '/api/search?q=meera');
check(r.json.data?.hits?.some((h) => h.title === 'Meera Iyer' && h.href.startsWith('/leads/')), 'global search finds the imported lead', r.json);
r = await C.req('GET', '/api/search?q=Ravi');
check(r.status === 200 && Array.isArray(r.json.data?.hits), 'rep can search (scoped to own leads)', r.json);

// ---------- WhatsApp automation set-up (before the events) ----------
r = await A.req('POST', '/api/whatsapp/templates', { name: 'payment_thanks', language: 'en', category: 'UTILITY', body: 'Hi {{1}}, we received {{2}} for invoice {{3}}. Thank you!', variables: 'contact.firstName, payment.amount' });
check(r.status === 400, 'template with a missing variable mapping is refused', r.json);
r = await A.req('POST', '/api/whatsapp/templates', { name: 'payment_thanks', language: 'en', category: 'UTILITY', body: 'Hi {{1}}, we received {{2}} for invoice {{3}}. Thank you!', variables: 'contact.firstName, payment.amount, invoice.number' });
const tpl = r.json.data;
check(r.status === 201, 'approved template registered', r.json);
r = await A.req('POST', '/api/whatsapp/automations', { name: 'Thank for payment', trigger: 'PAYMENT_RECEIVED', templateId: tpl?.id });
check(r.status === 201, 'automation rule created', r.json);
r = await A.req('POST', '/api/whatsapp/broadcasts', { name: 'Test', templateId: tpl?.id, dryRun: true });
check(typeof r.json.data?.count === 'number' && r.json.data.count >= 2, 'broadcast dry run counts reachable leads', r.json);

// ---------- Convert → client, project, portal ----------
r = await A.req('POST', `/api/leads/${lead.id}/convert`, { createProject: true, projectTitle: 'Clinic website' });
const conv = r.json.data;
check(r.status === 201 && conv?.clientId && conv?.projectId, 'lead converted to client + project', r.json);
r = await A.req('POST', `/api/clients/${conv.clientId}/portal`, {});
const pToken = r.json.data?.url?.split('/invite/')[1];
check(r.status === 201 && pToken, 'client portal invite created', r.json);
r = await P.req('POST', '/api/invitations/accept', { token: pToken, name: 'Ravi Kumar', password: pw() + 'x' });
check(r.status === 200 || r.status === 201, 'client accepts portal invite', r.json);
r = await P.page('/portal');
check(r.status === 200 && r.text.includes('Clinic website'), 'portal shows the project', r.status);
r = await P.req('GET', '/api/leads');
check(r.status === 403, 'client login cannot reach leads API', r.status);

r = await A.req('POST', `/api/projects/${conv.projectId}/milestones`, { title: 'Design approval', amount: '50000', dueDate: today });
const ms = r.json.data;
check(r.status === 201, 'milestone added', r.json);
r = await A.req('PATCH', `/api/milestones/${ms.id}`, { status: 'DELIVERED' });
check(r.status === 200, 'milestone delivered', r.json);
r = await P.req('PATCH', `/api/portal/milestones/${ms.id}`, { action: 'changes' });
check(r.status === 400, 'asking for changes needs a note', r.json);
r = await P.req('PATCH', `/api/portal/milestones/${ms.id}`, { action: 'approve' });
check(r.status === 200, 'client approves the milestone in the portal', r.json);
r = await P.req('PATCH', `/api/portal/milestones/${ms.id}`, { action: 'approve' });
check(r.status === 409, 'approving twice is refused', r.json);
r = await P.req('POST', `/api/clients/${conv.clientId}/requirements`, { scopeSummary: 'Add an online booking page', projectId: conv.projectId });
check(r.status === 201, 'client submits requirements from the portal', r.json);

// ---------- Finance ----------
r = await A.req('POST', '/api/invoices', { clientId: conv.clientId, projectId: conv.projectId, items: [{ description: 'Website design', taxCode: '998314', quantity: '1', unitPrice: '50000', taxRate: 18 }], issue: true });
const inv = r.json.data;
check(r.status === 201 && inv?.status === 'SENT' && Number(inv.total) === 59000, 'GST invoice issued (50,000 + 18% = 59,000)', r.json);
r = await A.req('POST', `/api/invoices/${inv.id}/payments`, { amount: '20000', paidOn: today, method: 'UPI', reference: 'UTR123' });
check(r.status === 201 && r.json.data?.receiptNo, 'part payment recorded with a receipt number', r.json);
r = await A.req('POST', `/api/invoices/${inv.id}/payments`, { amount: '50000', paidOn: today, method: 'UPI' });
check(r.status === 400 || r.status === 409, 'overpayment is refused', r.json);
r = await P.page(`/portal/invoices/${inv.id}`);
check(r.status === 200 && r.text.includes(inv.number), 'client sees the invoice in the portal', r.status);

// Worker: the payment automation runs and is logged (not delivered: WhatsApp not connected here).
let logged = false;
for (let i = 0; i < 20 && !logged; i++) {
  await sleep(1500);
  r = await A.page('/assistant?tab=automation');
  logged = r.text.includes('we received') && r.text.includes(inv.number);
}
check(logged, 'worker ran the WhatsApp automation and logged the message', r.status);

// ---------- Notifications ----------
r = await A.req('GET', '/api/notifications');
check(r.status === 200 && r.json.data.items.some((n) => /approved/i.test(n.title)), 'admin is notified of the client approval', r.json);
r = await A.req('POST', '/api/notifications', { all: true });
r = await A.req('GET', '/api/notifications');
check(r.json.data?.unread === 0, 'mark all read', r.json);

// ---------- AI assistant: website chat ----------
r = await A.req('POST', '/api/assistant/packages', { name: 'Business website', description: 'Five-page responsive website', price: '45000', features: 'Design\nHosting setup' });
check(r.status === 201, 'service package added', r.json);
r = await anon.req('POST', `/api/public/chat/${slug}`, { message: 'Hi, how much is a website? My number is 9822211100' });
check(r.status === 200 && r.json.data?.reply && r.json.data?.inquiryId, 'website chat answers a visitor', r.json);
r = await A.req('GET', '/api/search?q=9822211100');
check(r.json.data?.hits?.length > 0, 'visitor who left a number became a lead', r.json);
r = await anon.page(`/widget/${slug}`);
check(r.status === 200, 'chat widget page is public', r.status);
r = await anon.req('GET', `/api/public/embed/${slug}`);
check(r.status === 200 && r.type.includes('javascript'), 'embed script served', r.type);

// ---------- HR ----------
r = await C.req('POST', '/api/hr/attendance', { action: 'in' });
check(r.status === 200 || r.status === 201, 'rep checks in', r.json);
r = await C.req('POST', '/api/hr/attendance', { action: 'in' });
check(r.status >= 400, 'checking in twice is refused', r.json);
const nextMonday = (() => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + ((8 - d.getUTCDay()) % 7 || 7) + 7);
  return d.toISOString().slice(0, 10);
})();
r = await C.req('POST', '/api/hr/leave', { type: 'CASUAL', startDate: nextMonday, endDate: nextMonday, reason: 'Family function' });
const leave = r.json.data;
check(r.status === 201, 'rep applies for leave', r.json);
r = await C.req('PATCH', `/api/hr/leave/${leave?.id}`, { status: 'APPROVED' });
check(r.status === 403, 'rep cannot approve own leave', r.json);
r = await A.req('PATCH', `/api/hr/leave/${leave?.id}`, { status: 'APPROVED' });
check(r.status === 200, 'admin approves the leave', r.json);

// ---------- Sales targets ----------
r = await A.req('POST', '/api/sales/targets', { userId: rep.user.id, periodType: 'MONTHLY', date: today, targetAmount: '500000', targetDeals: 5 });
check(r.status === 201 || r.status === 200, 'monthly target set for the rep', r.json);

// ---------- Chat ----------
r = await A.req('POST', '/api/chat/channels', { name: 'Sales floor', memberIds: [rep.user.id] });
const ch = r.json.data;
check(r.status === 201, 'group created', r.json);
r = await A.req('POST', `/api/chat/channels/${ch.id}/messages`, { content: 'Welcome @Chetan, call Ravi today' });
check(r.status === 201, 'message sent', r.json);
r = await C.req('GET', `/api/chat/channels/${ch.id}/messages`);
check(r.json.data?.messages?.some?.((m) => m.content.includes('Welcome')) || JSON.stringify(r.json).includes('Welcome'), 'rep reads the message', r.json);
r = await C.req('GET', '/api/notifications');
check(r.json.data?.items?.some((n) => /mention/i.test(n.title) || /Asha/.test(n.title)), 'rep notified of the @mention', r.json);
r = await P.req('POST', '/api/chat/channels', { name: 'Sneaky' });
check(r.status === 403, 'client cannot create staff groups', r.json);

// ---------- Passwords ----------
r = await anon.req('POST', '/api/auth/forgot', { email: cEmail });
check(r.status === 200 && typeof r.json.data?.emailed === 'boolean', 'forgot password answers', r.json);
const newPw = pw();
r = await C.req('POST', '/api/auth/password', { currentPassword: 'wrong-password', newPassword: newPw });
check(r.status === 400, 'change password needs the current one', r.json);
r = await C.req('POST', '/api/auth/password', { currentPassword: cPw, newPassword: newPw });
check(r.status === 200, 'rep changes password and stays signed in', r.json);
cPw = newPw;
r = await C.req('GET', '/api/auth/me');
check(r.status === 200, 'rep session still valid after change', r.status);
r = await A.req('POST', `/api/team/${rep.id}/reset-link`, {});
const resetToken = r.json.data?.url?.split('/reset-password/')[1];
check(r.status === 201 && resetToken, 'admin creates a reset link for the rep', r.json);
r = await anon.page(`/reset-password/${resetToken}`);
check(r.status === 200 && r.text.includes('Choose a new password'), 'reset page opens', r.status);
const resetPw = pw();
r = await anon.req('POST', '/api/auth/reset', { token: resetToken, password: resetPw });
check(r.status === 200, 'password reset with the link', r.json);
r = await anon.req('POST', '/api/auth/reset', { token: resetToken, password: pw() });
check(r.status === 400, 'reset link works only once', r.json);
r = await C.req('GET', '/api/auth/me');
check(r.status === 401, 'old sessions end after a reset', r.status);
r = await C.req('POST', '/api/auth/login', { email: cEmail, password: resetPw });
check(r.status === 200, 'rep signs in with the new password', r.json);

// ---------- Reports ----------
for (const rep of ['revenue', 'lead-sources', 'tax-register', 'aging', 'audit']) {
  r = await A.req('GET', `/api/reports/export?report=${rep}&from=${today.slice(0, 7)}-01&to=${today}`);
  check(r.status === 200 && r.type.includes('csv'), `report ${rep} exports as CSV`, r.status);
}

// ---------- Every page renders ----------
const pages = [
  '/dashboard', '/leads', '/leads?view=board', `/leads/${lead.id}`, '/clients', `/clients/${conv.clientId}`, '/projects', `/projects/${conv.projectId}`,
  '/finance', '/finance?tab=invoices', '/finance?tab=quotations', '/finance?tab=cashbook', '/finance?tab=purchases', '/finance?tab=parties', '/finance?tab=catalog',
  `/finance/invoices/${inv.id}`, '/finance/invoices/new', '/finance/quotations/new', '/finance/purchases/new',
  '/hr', '/hr?tab=team', '/hr?tab=directory', '/sales', '/reports', '/reports?report=revenue', '/reports?report=audit', '/chat', `/chat?channel=${ch.id}`, '/marketing',
  '/assistant', '/assistant?tab=packages', '/assistant?tab=website', '/assistant?tab=automation', '/assistant?tab=broadcasts', '/assistant/whatsapp', '/account', '/settings',
];
for (const p of pages) {
  r = await A.page(p);
  check(r.status === 200 && !/Application error|Internal Server Error/.test(r.text), `page ${p} renders`, r.status);
}
for (const p of ['/portal', '/portal?tab=invoices', '/portal?tab=requirements', '/chat', '/account']) {
  r = await P.page(p);
  check(r.status === 200, `client page ${p} renders`, r.status);
}
r = await P.page('/finance');
check(r.status === 307 || r.status === 302 || r.status === 303, 'client is kept out of Finance', r.status);
for (const p of ['/forgot-password', '/login', '/signup']) {
  r = await anon.page(p);
  check(r.status === 200, `public page ${p} renders`, r.status);
}

console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED');
process.exit(failures ? 1 : 0);
