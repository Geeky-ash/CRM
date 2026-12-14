/**
 * Data check: creates realistic test companies through the app's own API (the same calls the
 * screens make), then reads every record straight from the database to confirm it was stored
 * correctly, with the right amounts and dates, under the right company. Finally checks that no
 * company can see another's data. The companies stay in the database so you can sign in and look.
 *
 *   DATABASE_URL=<the test database the app uses> SMOKE_URL=http://localhost:3000 npm run data:check
 *
 * Needs the app AND the worker running against that database. Refuses a non-local database unless
 * DATA_CHECK_ALLOW_REMOTE=1, so test companies never land in production by accident.
 * Sign-in details for the test companies are written to DATA_CHECK_LOGINS (default: data-check-logins.txt
 * in the current folder; git-ignored). Sign-ups are rate limited: about one run an hour per server.
 */
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import prismaPkg from '@prisma/client';

const { PrismaClient } = prismaPkg;
const BASE = process.env.SMOKE_URL || 'http://localhost:3000';
const DB_URL = process.env.DATABASE_URL || '';
const LOGINS_FILE = process.env.DATA_CHECK_LOGINS || 'data-check-logins.txt';

if (!DB_URL) {
  console.error('Set DATABASE_URL to the database the running app uses.');
  process.exit(2);
}
const dbHost = (() => {
  try {
    return new URL(DB_URL).hostname;
  } catch {
    return '';
  }
})();
if (!['localhost', '127.0.0.1', '::1', 'db'].includes(dbHost) && process.env.DATA_CHECK_ALLOW_REMOTE !== '1') {
  console.error(`DATABASE_URL points at ${dbHost}, not a local test database. Set DATA_CHECK_ALLOW_REMOTE=1 to run anyway.`);
  process.exit(2);
}

const db = new PrismaClient({ datasources: { db: { url: DB_URL } } });
const run = Date.now().toString(36);
// Addresses that receive email (invitations, portal links, password resets). On a site with email
// switched on, set SMOKE_INBOX=you@gmail.com so they arrive as you+tag@gmail.com instead of
// bouncing off example.test, which hurts the sender's reputation with the email provider.
const inbox = (tag) => (process.env.SMOKE_INBOX ? process.env.SMOKE_INBOX.replace('@', `+${tag}@`) : `${tag}@example.test`);
const pw = () => randomBytes(12).toString('base64url');
const today = new Date().toISOString().slice(0, 10);
const inDays = (n) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);
const num = (d) => Number(d); // Prisma Decimal -> number
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failures = 0;
let passes = 0;
let section = '';
const check = (cond, label, extra) => {
  if (cond) passes++;
  else failures++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  [${section}] ${label}${!cond && extra !== undefined ? '  -> ' + JSON.stringify(extra, (_, v) => (typeof v === 'bigint' ? String(v) : v)).slice(0, 400) : ''}`);
  return cond;
};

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
    return { status: res.status, json, data: json?.data, text };
  }
}

/** Three companies in different trades and states, so GST, wording and templates all get exercised. */
const COMPANIES = [
  {
    name: 'Northwind Digital', industry: 'AGENCY', stateCode: '27', taxId: '27AAPFN1234F1Z5', city: 'Pune',
    admin: 'Asha Mehta', rep: 'Chetan Rao', field: 'Project type',
    leads: [
      { name: 'Ravi Kumar', company: 'Kumar Clinics', phone: '9876500001', dealValue: '250000', source: 'REFERRAL', field: 'Website' },
      { name: 'Meera Iyer', company: 'Iyer & Co', phone: '9876500002', dealValue: '480000.50', source: 'META_ADS', field: 'Mobile app' },
    ],
    service: { name: 'Business website', price: '45000', taxRate: 18, sac: '998314' },
    clientState: '27', // same state -> CGST + SGST
    vendor: { name: 'CloudHost Pvt Ltd', taxId: '27AABCC1111D1Z2' },
  },
  {
    name: 'Skyline Realty', industry: 'REAL_ESTATE', stateCode: '29', taxId: '29AAKFS5678K1Z3', city: 'Bengaluru',
    admin: 'Imran Shaikh', rep: 'Divya Nair', field: 'Budget range',
    leads: [
      { name: 'Anil Gupta', company: '', phone: '9876500011', dealValue: '8500000', source: 'WEBSITE_FORM', field: '80L - 1Cr' },
      { name: 'Sunita Reddy', company: 'Reddy Holdings', phone: '9876500012', dealValue: '12500000', source: 'WALK_IN', field: '1Cr+' },
    ],
    service: { name: 'Site visit and documentation', price: '15000', taxRate: 18, sac: '997221' },
    clientState: '27', // other state -> IGST
    vendor: { name: 'PrintFast Signage', taxId: '29AAGFP2222E1Z9' },
  },
  {
    name: 'Bright Minds Academy', industry: 'EDUCATION', stateCode: '07', taxId: '07AABTB9012M1Z1', city: 'New Delhi',
    admin: 'Kavita Singh', rep: 'Rahul Verma', field: 'Exam target',
    leads: [
      { name: 'Priya Sharma', company: '', phone: '9876500021', dealValue: '60000', source: 'INSTAGRAM', field: 'JEE 2-year' },
      { name: 'Arjun Das', company: '', phone: '9876500022', dealValue: '35000.75', source: 'REFERRAL', field: 'NEET crash course' },
    ],
    service: { name: 'JEE coaching (2 years)', price: '60000', taxRate: 18, sac: '999293' },
    clientState: null, // no state on file -> treated as intra-state
    vendor: { name: 'Book Depot', taxId: '07AACFB3333F1Z4' },
  },
];

const ALL_MODULES = ['dashboard', 'leads', 'marketing', 'sales', 'clients', 'projects', 'chat', 'hr', 'finance', 'reports', 'assistant', 'settings', 'portal'];
const created = []; // per company: ids to check isolation with
const logins = [];

async function checkCompany(spec) {
  const A = new Client();
  const R = new Client();
  const anon = new Client();
  const adminEmail = inbox(`${spec.admin.split(' ')[0].toLowerCase()}-${run}`);
  const repEmail = inbox(`${spec.rep.split(' ')[0].toLowerCase()}-${run}`);
  const adminPw = pw();
  const repPw = pw();
  const ids = { name: spec.name };

  // ---------- Company and settings ----------
  section = `${spec.name} / Company`;
  let r = await A.req('POST', '/api/auth/signup', { companyName: spec.name, industry: spec.industry, name: spec.admin, email: adminEmail, password: adminPw });
  if (!check(r.status === 201, 'signs up', r.json)) return null;
  const me = (await A.req('GET', '/api/auth/me')).data;
  const orgId = me.organization.id;
  ids.orgId = orgId;
  logins.push(`${spec.name} (${spec.industry})\n  admin: ${adminEmail} / ${adminPw}\n  sales: ${repEmail} / ${repPw}`);
  await A.req('PATCH', '/api/org', { enabledModules: ALL_MODULES });
  r = await A.req('PATCH', '/api/org', { taxSystem: 'GST_IN', taxId: spec.taxId, stateCode: spec.stateCode });
  check(r.status === 200, 'company tax details saved', r.json);

  const org = await db.organization.findUnique({ where: { id: orgId } });
  check(org?.name === spec.name && org.industry === spec.industry, 'company row: name and industry', org && { name: org.name, industry: org.industry });
  check(org?.taxId === spec.taxId && org.stateCode === spec.stateCode && org.taxSystem === 'GST_IN', 'company row: GSTIN, state, tax system', org && { taxId: org.taxId, stateCode: org.stateCode });
  check(ALL_MODULES.every((m) => org?.enabledModules?.includes(m)), 'company row: modules switched on', org?.enabledModules);
  const adminUser = await db.user.findUnique({ where: { email: adminEmail }, include: { memberships: true } });
  check(adminUser?.name === spec.admin && adminUser.passwordHash && adminUser.passwordHash !== adminPw, 'admin user stored with a hashed password', adminUser && { name: adminUser.name });
  check(adminUser?.memberships.some((m) => m.organizationId === orgId && m.role === 'ADMIN'), 'admin membership in this company', adminUser?.memberships);
  const pipeline = await db.pipeline.findFirst({ where: { organizationId: orgId, isDefault: true }, include: { stages: { orderBy: { sortOrder: 'asc' } } } });
  check(pipeline && pipeline.stages.length >= 4, `default pipeline created from the ${spec.industry} template`, pipeline?.stages?.map((s) => s.name));

  // ---------- Team ----------
  section = `${spec.name} / Team`;
  r = await A.req('POST', '/api/invitations', { email: repEmail, role: 'SALES' });
  const token = r.data?.url?.split('/invite/')[1];
  check(r.status === 201 && token, 'sales person invited', r.json);
  r = await R.req('POST', '/api/invitations/accept', { token, name: spec.rep, password: repPw });
  check(r.status === 200 || r.status === 201, 'invitation accepted', r.json);
  const repUser = await db.user.findUnique({ where: { email: repEmail }, include: { memberships: true } });
  const repMember = repUser?.memberships.find((m) => m.organizationId === orgId);
  check(repMember?.role === 'SALES', 'sales membership stored', repUser?.memberships);
  const inv = await db.invitation.findFirst({ where: { organizationId: orgId, email: repEmail } });
  check(inv?.acceptedAt, 'invitation marked accepted', inv && { acceptedAt: inv.acceptedAt });
  ids.repUserId = repUser?.id;

  // ---------- Custom field ----------
  section = `${spec.name} / Settings`;
  r = await A.req('POST', '/api/custom-fields', { entity: 'LEAD', label: spec.field, type: 'TEXT', showInList: true });
  check(r.status === 201, `custom field "${spec.field}" added`, r.json);
  const fieldKey = r.data?.key;
  const fieldDef = await db.customFieldDef.findFirst({ where: { organizationId: orgId, label: spec.field } });
  check(fieldDef?.entity === 'LEAD' && fieldDef.type === 'TEXT' && fieldDef.key === fieldKey, 'custom field stored', fieldDef);

  // ---------- Leads ----------
  section = `${spec.name} / Leads`;
  const leadIds = [];
  for (const l of spec.leads) {
    const email = `${l.name.split(' ')[0].toLowerCase()}-${run}@example.test`;
    r = await A.req('POST', '/api/leads', { name: l.name, email, phone: l.phone, company: l.company || undefined, source: l.source, dealValue: l.dealValue, customFields: { [fieldKey]: l.field } });
    if (!check(r.status === 201, `lead "${l.name}" created`, r.json)) continue;
    leadIds.push(r.data.id);
    const row = await db.lead.findUnique({ where: { id: r.data.id } });
    check(row?.organizationId === orgId, `lead "${l.name}": belongs to this company`, row?.organizationId);
    check(row?.name === l.name && row.email === email && row.phone === l.phone && row.source === l.source, `lead "${l.name}": contact details and source`, row && { name: row.name, phone: row.phone, source: row.source });
    check(num(row?.dealValue) === Number(l.dealValue), `lead "${l.name}": deal value ${l.dealValue} stored exactly`, row && String(row.dealValue));
    check(row?.customFields?.[fieldKey] === l.field, `lead "${l.name}": custom field value`, row?.customFields);
    check(row?.assignedToId, `lead "${l.name}": assigned to someone automatically`, row?.assignedToId);
    check(pipeline?.stages.some((s) => s.id === row?.stageId), `lead "${l.name}": in a stage of the default pipeline`, row?.stageId);
  }
  ids.leadId = leadIds[0];

  // Move the first lead along the pipeline with a note, and schedule a follow-up.
  const nextStage = pipeline?.stages[2];
  r = await A.req('PATCH', `/api/leads/${leadIds[0]}`, { stageId: nextStage?.id, note: 'Discussed scope on call; sending proposal.' });
  check(r.status === 200, `lead moved to "${nextStage?.name}" with a note`, r.json);
  const moved = await db.lead.findUnique({ where: { id: leadIds[0] } });
  check(moved?.stageId === nextStage?.id, 'lead row: new stage saved', moved?.stageId);
  const acts = await db.leadActivity.findMany({ where: { leadId: leadIds[0] } });
  check(acts.some((a) => JSON.stringify(a).includes('Discussed scope on call')), 'lead history: note saved', acts.map((a) => a.type));
  check(acts.every((a) => a.organizationId === orgId), 'lead history: rows belong to this company', acts.map((a) => a.organizationId));

  const dueAt = new Date(Date.now() + 2 * 86400_000);
  dueAt.setUTCSeconds(0, 0);
  r = await A.req('POST', `/api/leads/${leadIds[0]}/follow-ups`, { dueAt: dueAt.toISOString(), notes: 'Call back about the proposal' });
  check(r.status === 201, 'follow-up scheduled', r.json);
  const fu = await db.followUp.findFirst({ where: { leadId: leadIds[0] } });
  check(fu && fu.dueAt.getTime() === dueAt.getTime() && fu.organizationId === orgId, 'follow-up row: exact time, this company', fu && { dueAt: fu.dueAt });
  const reminder = await db.job.findFirst({ where: { dedupeKey: `followup:${fu?.id}` } });
  check(reminder?.status === 'PENDING' && reminder.runAt <= dueAt, 'reminder job queued for the worker', reminder && { status: reminder.status, runAt: reminder.runAt });

  // CSV import.
  const csv = `Name,Phone,Email,Notes\nImport One ${run},98111${String(Math.floor(Math.random() * 1e5)).padStart(5, '0')},,From the old sheet\nImport Two ${run},98222${String(Math.floor(Math.random() * 1e5)).padStart(5, '0')},,\n`;
  r = await A.req('POST', '/api/leads/import', { csv, source: 'OTHER' });
  check(r.data?.created === 2, 'CSV import created 2 leads', r.json);
  const imported = await db.lead.count({ where: { organizationId: orgId, name: { startsWith: 'Import ' } } });
  check(imported === 2, 'imported leads are in the database', imported);

  // Website contact form (public, from the company's own site).
  r = await anon.req('POST', `/api/public/leads/${me.organization.slug}`, { name: `Web Enquiry ${run}`, phone: `97000${String(Math.floor(Math.random() * 1e5)).padStart(5, '0')}`, message: 'Please call me back' }, { origin: 'https://company-site.example' });
  check(r.status === 200, 'website form accepted', r.json);
  const webLead = await db.lead.findFirst({ where: { organizationId: orgId, name: `Web Enquiry ${run}` } });
  check(webLead?.source === 'WEBSITE_FORM', 'website-form lead stored with source WEBSITE_FORM', webLead?.source);

  // ---------- Catalogue and quotation ----------
  section = `${spec.name} / Finance`;
  r = await A.req('POST', '/api/catalog', { name: spec.service.name, taxCode: spec.service.sac, unitPrice: spec.service.price, taxRate: spec.service.taxRate });
  check(r.status === 201, 'catalogue item added', r.json);
  const cat = await db.catalogItem.findFirst({ where: { organizationId: orgId, name: spec.service.name } });
  check(cat && num(cat.unitPrice) === Number(spec.service.price) && num(cat.taxRate) === spec.service.taxRate && cat.taxCode === spec.service.sac, 'catalogue row: price, GST rate, SAC', cat && { unitPrice: String(cat.unitPrice), taxRate: String(cat.taxRate) });

  r = await A.req('POST', '/api/quotations', { leadId: leadIds[0], items: [{ description: spec.service.name, taxCode: spec.service.sac, quantity: '2', unitPrice: spec.service.price, taxRate: spec.service.taxRate, catalogItemId: cat?.id }], discount: '1000' });
  check(r.status === 201, 'quotation created from the catalogue', r.json);
  const q = await db.quotation.findFirst({ where: { organizationId: orgId }, include: { items: true } });
  const qSub = 2 * Number(spec.service.price);
  const qTax = Math.round((qSub - 1000) * spec.service.taxRate) / 100;
  check(q && num(q.subtotal) === qSub && num(q.discount) === 1000, `quotation: subtotal ${qSub}, discount 1000`, q && { subtotal: String(q.subtotal), discount: String(q.discount) });
  check(q && num(q.taxTotal) === qTax && num(q.total) === qSub - 1000 + qTax, `quotation: tax ${qTax} on the discounted amount, total ${qSub - 1000 + qTax}`, q && { taxTotal: String(q.taxTotal), total: String(q.total) });
  check(q?.items.length === 1 && q.items[0].organizationId === orgId && num(q.items[0].quantity) === 2, 'quotation line stored', q?.items);
  check(/^QT/.test(q?.number ?? ''), `quotation numbered (${q?.number})`, q?.number);

  // ---------- Convert to client and project ----------
  section = `${spec.name} / Clients & Projects`;
  r = await A.req('POST', `/api/leads/${leadIds[0]}/convert`, { createProject: true, projectTitle: `${spec.service.name} for ${spec.leads[0].name}` });
  check(r.status === 201 && r.data?.clientId && r.data?.projectId, 'lead converted to client and project', r.json);
  const clientId = r.data?.clientId;
  const projectId = r.data?.projectId;
  ids.clientId = clientId;
  ids.projectId = projectId;
  const client = await db.client.findUnique({ where: { id: clientId } });
  check(client?.organizationId === orgId && client.companyName === (spec.leads[0].company || spec.leads[0].name) && client.phone === spec.leads[0].phone, 'client row: company, phone, in this company', client && { companyName: client.companyName, phone: client.phone });
  const wonLead = await db.lead.findUnique({ where: { id: leadIds[0] }, include: { stage: true } });
  check(wonLead?.clientId === clientId && wonLead.stage?.kind === 'WON', 'lead linked to the client and marked Won', wonLead && { clientId: wonLead.clientId, stage: wonLead.stage?.name });
  const project = await db.project.findUnique({ where: { id: projectId } });
  check(project?.organizationId === orgId && project.clientId === clientId, 'project row linked to the client', project && { clientId: project.clientId });

  if (spec.clientState) {
    r = await A.req('PATCH', `/api/clients/${clientId}`, { stateCode: spec.clientState });
    check(r.status === 200, `client state set to ${spec.clientState}`, r.json);
  }

  r = await A.req('POST', `/api/projects/${projectId}/milestones`, { title: 'Phase 1', amount: '40000', dueDate: inDays(14) });
  check(r.status === 201, 'milestone added', r.json);
  const ms = await db.milestone.findFirst({ where: { projectId, title: 'Phase 1' } });
  check(ms && num(ms.amount) === 40000 && ms.dueDate?.toISOString().slice(0, 10) === inDays(14), 'milestone row: amount and due date', ms && { amount: String(ms.amount), dueDate: ms.dueDate });
  r = await A.req('POST', `/api/projects/${projectId}/tasks`, { title: 'Kick-off meeting', assignedToId: repUser?.id, priority: 'HIGH', dueDate: inDays(3), estimatedHours: 2 });
  check(r.status === 201, 'task added and assigned', r.json);
  const task = await db.task.findFirst({ where: { projectId, title: 'Kick-off meeting' } });
  check(task?.assignedToId === repUser?.id && task.priority === 'HIGH' && num(task.estimatedHours) === 2 && task.organizationId === orgId, 'task row: assignee, priority, hours', task && { priority: task.priority, est: String(task.estimatedHours) });

  // ---------- Invoice and payment ----------
  section = `${spec.name} / Finance`;
  r = await A.req('POST', '/api/invoices', { clientId, projectId, milestoneId: ms?.id, items: [{ description: 'Phase 1', taxCode: spec.service.sac, quantity: '1', unitPrice: '40000', taxRate: 18 }], issue: true });
  check(r.status === 201, 'invoice issued', r.json);
  const invoice = await db.invoice.findFirst({ where: { organizationId: orgId }, include: { items: true } });
  ids.invoiceId = invoice?.id;
  const intra = !spec.clientState || spec.clientState === spec.stateCode;
  const tb = invoice?.taxBreakdown ?? {};
  const tbText = JSON.stringify(tb);
  check(invoice && num(invoice.subtotal) === 40000 && num(invoice.taxTotal) === 7200 && num(invoice.total) === 47200, 'invoice: 40,000 + 18% GST = 47,200', invoice && { sub: String(invoice.subtotal), tax: String(invoice.taxTotal), total: String(invoice.total) });
  check(intra ? /CGST/.test(tbText) && /SGST/.test(tbText) && !/IGST/.test(tbText) : /IGST/.test(tbText) && !/CGST/.test(tbText), `invoice: ${intra ? 'CGST + SGST (same state)' : 'IGST (other state)'}`, tb);
  check(invoice?.status === 'SENT' && /^INV/.test(invoice.number), `invoice status SENT, numbered (${invoice?.number})`, invoice && { status: invoice.status, number: invoice.number });
  check(invoice?.items.every((i) => i.organizationId === orgId), 'invoice lines belong to this company', invoice?.items?.length);

  r = await A.req('POST', `/api/invoices/${invoice?.id}/payments`, { amount: '20000', paidOn: today, method: 'UPI', reference: `UTR${run}` });
  check(r.status === 201, 'part payment recorded', r.json);
  const paid = await db.invoice.findUnique({ where: { id: invoice?.id }, include: { payments: true } });
  check(num(paid?.amountPaid) === 20000 && paid.status === 'PARTIALLY_PAID', 'invoice: 20,000 paid, status partly paid', paid && { amountPaid: String(paid.amountPaid), status: paid.status });
  check(paid?.payments.length === 1 && paid.payments[0].reference === `UTR${run}` && paid.payments[0].receiptNo, 'payment row with UPI reference and receipt number', paid?.payments);

  // ---------- Vendor, purchase, cashbook ----------
  r = await A.req('POST', '/api/parties', { name: spec.vendor.name, type: 'VENDOR', taxId: spec.vendor.taxId, phone: '9000000001' });
  check(r.status === 201, 'vendor added', r.json);
  const vendor = await db.party.findFirst({ where: { organizationId: orgId, name: spec.vendor.name } });
  check(vendor?.type === 'VENDOR' && vendor.taxId === spec.vendor.taxId, 'vendor row', vendor && { type: vendor.type });
  r = await A.req('POST', '/api/purchases', { partyId: vendor?.id, billNumber: `B-${run}`, billDate: today, items: [{ description: 'Annual service', quantity: '1', unitPrice: '10000', taxRate: 18 }] });
  check(r.status === 201, 'purchase bill recorded', r.json);
  const bill = await db.purchaseBill.findFirst({ where: { organizationId: orgId }, include: { items: true } });
  check(bill && num(bill.total) === 11800 && bill.items.length === 1 && bill.partyId === vendor?.id, 'purchase row: 10,000 + 18% = 11,800, linked to vendor', bill && { total: String(bill.total) });
  r = await A.req('POST', '/api/cash', { date: today, type: 'EXPENSE', category: 'Office', amount: '1250.50', method: 'CASH', description: 'Tea and snacks' });
  check(r.status === 201, 'cashbook expense recorded', r.json);
  const cash = await db.cashEntry.findFirst({ where: { organizationId: orgId, description: 'Tea and snacks' } });
  check(cash && num(cash.amount) === 1250.5 && cash.type === 'EXPENSE' && cash.method === 'CASH', 'cashbook row: 1,250.50 cash expense', cash && { amount: String(cash.amount) });

  // ---------- HR ----------
  section = `${spec.name} / HR`;
  r = await R.req('POST', '/api/hr/attendance', { action: 'in' });
  check(r.status === 200 || r.status === 201, 'sales person checks in', r.json);
  const att = await db.attendanceLog.findFirst({ where: { organizationId: orgId, userId: repUser?.id } });
  check(att?.checkIn && !att.checkOut, 'attendance row with check-in time', att && { checkIn: att.checkIn });
  const leaveDay = inDays(10);
  r = await R.req('POST', '/api/hr/leave', { type: 'CASUAL', startDate: leaveDay, endDate: leaveDay, reason: 'Family function' });
  check(r.status === 201, 'leave requested', r.json);
  r = await A.req('PATCH', `/api/hr/leave/${r.data?.id}`, { status: 'APPROVED' });
  check(r.status === 200, 'leave approved by admin', r.json);
  const leave = await db.leaveRequest.findFirst({ where: { organizationId: orgId, userId: repUser?.id } });
  check(leave?.status === 'APPROVED' && leave.startDate.toISOString().slice(0, 10) === leaveDay && leave.reason === 'Family function', 'leave row: approved, right date and reason', leave && { status: leave.status, start: leave.startDate });

  // ---------- Sales ----------
  section = `${spec.name} / Sales`;
  r = await A.req('POST', '/api/sales/targets', { userId: repUser?.id, periodType: 'MONTHLY', date: today, targetAmount: '500000', targetDeals: 5 });
  check(r.status === 200 || r.status === 201, 'monthly target set', r.json);
  const target = await db.salesTarget.findFirst({ where: { organizationId: orgId, userId: repUser?.id } });
  check(target && num(target.targetAmount) === 500000 && target.targetDeals === 5, 'target row: 5,00,000 and 5 deals', target && { amount: String(target.targetAmount) });

  // ---------- Chat ----------
  section = `${spec.name} / Chat`;
  r = await A.req('POST', '/api/chat/channels', { name: 'Team room', memberIds: [repUser?.id] });
  check(r.status === 201, 'group created', r.json);
  const channelId = r.data?.id;
  r = await A.req('POST', `/api/chat/channels/${channelId}/messages`, { content: `Hello ${spec.rep.split(' ')[0]}, welcome aboard` });
  check(r.status === 201, 'message sent', r.json);
  const msg = await db.message.findFirst({ where: { channelId } });
  check(msg?.content.startsWith('Hello') && msg.organizationId === orgId, 'message row in this company', msg && { content: msg.content });
  const members = await db.channelMember.count({ where: { channelId } });
  check(members === 2, 'both people are members of the group', members);

  // ---------- AI assistant, WhatsApp, marketing ----------
  section = `${spec.name} / Assistant & Marketing`;
  r = await A.req('POST', '/api/assistant/packages', { name: spec.service.name, description: `${spec.service.name} offered by ${spec.name}`, price: spec.service.price, features: 'Consultation\nSupport' });
  check(r.status === 201, 'service package added', r.json);
  const pkg = await db.servicePackage.findFirst({ where: { organizationId: orgId } });
  check(pkg && num(pkg.price) === Number(spec.service.price), 'package row with price', pkg && { price: String(pkg.price) });
  r = await A.req('POST', '/api/whatsapp/templates', { name: 'welcome_note', language: 'en', category: 'UTILITY', body: 'Hi {{1}}, thanks for contacting {{2}}.', variables: 'contact.firstName, company.name' });
  check(r.status === 201, 'WhatsApp template added', r.json);
  r = await A.req('POST', '/api/whatsapp/automations', { name: 'Welcome new leads', trigger: 'LEAD_CREATED', templateId: r.data?.id });
  check(r.status === 201, 'WhatsApp automation added', r.json);
  const rule = await db.whatsAppAutomation.findFirst({ where: { organizationId: orgId } });
  check(rule?.trigger === 'LEAD_CREATED' && rule.active !== false, 'automation row', rule && { trigger: rule.trigger });
  r = await A.req('POST', '/api/marketing/campaigns', { name: `${spec.city} launch`, spend: '12000', dailyBudget: '800', impressions: 54000, clicks: 1300 });
  check(r.status === 201, 'ad campaign added', r.json);
  const camp = await db.adCampaign.findFirst({ where: { organizationId: orgId } });
  check(camp && num(camp.spend) === 12000 && camp.impressions === 54000 && camp.clicks === 1300, 'campaign row: spend, impressions, clicks', camp && { spend: String(camp.spend), impressions: camp.impressions });

  // ---------- Audit trail ----------
  section = `${spec.name} / Audit`;
  const audits = await db.auditLog.count({ where: { organizationId: orgId } });
  check(audits >= 5, `changes are recorded in the audit log (${audits} entries)`, audits);

  ids.admin = A;
  return ids;
}

// ---------- Run ----------
const health = await fetch(BASE + '/api/health').then((r) => r.json()).catch(() => null);
if (!health?.ok) {
  console.error(`The app is not reachable at ${BASE} (or its database is down).`);
  process.exit(2);
}

for (const spec of COMPANIES) {
  const ids = await checkCompany(spec);
  if (ids) created.push(ids);
}

// ---------- Company isolation ----------
section = 'Isolation';
for (const a of created) {
  for (const b of created) {
    if (a === b) continue;
    let r = await a.admin.req('GET', `/api/leads/${b.leadId}`);
    check(r.status === 404, `${a.name} cannot open a lead of ${b.name}`, r.status);
    r = await a.admin.req('PATCH', `/api/invoices/${b.invoiceId}`, { action: 'cancel' });
    check(r.status === 404, `${a.name} cannot cancel an invoice of ${b.name}`, r.status);
    r = await a.admin.req('GET', `/finance/invoices/${b.invoiceId}`);
    check(r.status === 404, `${a.name} cannot open the invoice page of ${b.name}`, r.status);
    r = await a.admin.req('PATCH', `/api/clients/${b.clientId}`, { companyName: 'Hijacked' });
    check(r.status === 404, `${a.name} cannot edit a client of ${b.name}`, r.status);
  }
  const r = await a.admin.req('GET', '/api/leads?pageSize=100');
  const foreign = (r.data?.items ?? []).filter((l) => created.some((o) => o !== a && o.leadId === l.id));
  check(r.status === 200 && foreign.length === 0, `${a.name} lead list shows only its own leads`, foreign.map((l) => l.name));
}
const hijacked = await db.client.count({ where: { companyName: 'Hijacked' } });
check(hijacked === 0, 'no client was changed by another company', hijacked);
const cancelled = await db.invoice.count({ where: { id: { in: created.map((c) => c.invoiceId) }, status: 'CANCELLED' } });
check(cancelled === 0, 'no invoice was cancelled by another company', cancelled);

// Worker: the follow-up reminders are queued per company and not mixed up.
section = 'Worker';
await sleep(3000);
const jobs = await db.job.findMany({ where: { organizationId: { in: created.map((c) => c.orgId) }, type: 'followup.reminder' } });
check(jobs.length === created.length, `one follow-up reminder queued per company (${jobs.length})`, jobs.length);

writeFileSync(LOGINS_FILE, `Test companies created ${new Date().toISOString()} on ${BASE}\n\n${logins.join('\n\n')}\n`);
console.log(`\nSign-in details for the test companies: ${LOGINS_FILE}`);
console.log(failures ? `\n${failures} FAILED, ${passes} passed` : `\nALL ${passes} CHECKS PASSED`);
await db.$disconnect();
process.exit(failures ? 1 : 0);
