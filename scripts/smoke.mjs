/**
 * End-to-end smoke test over HTTP: sign-up, company isolation, leads, invitations, team,
 * company switching, settings and page rendering. Exits non-zero if any check fails.
 */
import { randomBytes } from 'node:crypto';
// Usage: start the app (npm run dev) against an empty or test database, then: npm run smoke
// Creates throwaway companies with @example.test emails and random passwords.
const BASE = process.env.SMOKE_URL || 'http://localhost:3000';
const pw = () => randomBytes(12).toString('base64url');
let failures = 0;
const check = (cond, label, extra) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${!cond && extra !== undefined ? '  -> ' + JSON.stringify(extra).slice(0, 400) : ''}`);
  if (!cond) failures++;
};

class Client {
  cookie = '';
  async req(method, path, body) {
    const res = await fetch(BASE + path, {
      method,
      redirect: 'manual',
      headers: {
        ...(this.cookie ? { cookie: this.cookie } : {}),
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        origin: BASE,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.getSetCookie?.() ?? [];
    for (const c of set) if (c.startsWith('crm_session=')) this.cookie = c.split(';')[0];
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, json, location: res.headers.get('location'), text };
  }
}

const run = Date.now().toString(36);
// Addresses that receive email (invitations, portal links, password resets). On a site with email
// switched on, set SMOKE_INBOX=you@gmail.com so they arrive as you+tag@gmail.com instead of
// bouncing off example.test, which hurts the sender's reputation with the email provider.
const inbox = (tag) => (process.env.SMOKE_INBOX ? process.env.SMOKE_INBOX.replace('@', `+${tag}@`) : `${tag}@example.test`);
const A = new Client(), B = new Client(), C = new Client(), anon = new Client();
const aEmail = inbox(`owner-a-${run}`), bEmail = inbox(`owner-b-${run}`), cEmail = inbox(`rep-${run}`);
const aPw = pw(), bPw = pw(), cPw = pw();

// --- Sign-up ---
let r = await anon.req('POST', '/api/auth/signup', { companyName: 'Skyline Realty', industry: 'REAL_ESTATE', name: 'Asha Owner', email: aEmail, password: 'short' });
check(r.status === 400, 'signup rejects short password', r.json);
r = await A.req('POST', '/api/auth/signup', { companyName: 'Skyline Realty', industry: 'REAL_ESTATE', name: 'Asha Owner', email: aEmail, password: aPw });
check(r.status === 201 && A.cookie, 'company A (real estate) signs up', r.json);
r = await B.req('POST', '/api/auth/signup', { companyName: 'Bright Coaching', industry: 'EDUCATION', name: 'Bilal Owner', email: bEmail, password: bPw });
check(r.status === 201, 'company B (education) signs up', r.json);
r = await anon.req('POST', '/api/auth/signup', { companyName: 'Dup', industry: 'GENERAL', name: 'X', email: aEmail, password: pw() });
check(r.status === 409, 'signup with existing email is refused', r.json);

r = await A.req('GET', '/api/auth/me');
const meA = r.json.data;
check(r.status === 200 && meA?.role === 'ADMIN' && meA?.organization?.industry === 'REAL_ESTATE', '/me shows admin of real-estate company', r.json);
check(meA?.organization?.plan === 'TRIAL', 'new company is on trial', meA?.organization);

// --- Pipelines / fields from template ---
r = await A.req('GET', '/api/pipelines');
const pipeA = r.json.data?.[0];
check(r.status === 200 && pipeA?.stages?.some((s) => s.name === 'Site visit scheduled'), 'real-estate pipeline has site-visit stages', r.json);
r = await B.req('GET', '/api/pipelines');
const pipeB = r.json.data?.[0];
check(pipeB?.stages?.some((s) => s.name === 'Enrolled'), 'education pipeline has Enrolled stage', r.json);
r = await A.req('GET', '/api/custom-fields');
const fieldsA = r.json.data ?? [];
check(fieldsA.some((f) => f.key === 'property_type'), 'real-estate custom fields seeded', r.json);

// --- Leads ---
const ptype = fieldsA.find((f) => f.key === 'property_type');
r = await A.req('POST', '/api/leads', { name: 'Ravi Kumar', phone: '9876543210', source: 'WALK_IN', dealValue: '4500000', customFields: { property_type: 'Not a real option' } });
check(r.status === 400 && Object.keys(r.json.details ?? {}).some((k) => k.startsWith('customFields.')), 'bad custom field value is rejected per field', r.json);
r = await A.req('POST', '/api/leads', { name: 'Ravi Kumar', phone: '9876543210', source: 'WALK_IN', dealValue: '4500000', customFields: { property_type: ptype?.options?.[0], junk: 'x' } });
const leadA = r.json.data;
check(r.status === 201 && leadA?.stageId && leadA.customFields?.property_type === ptype?.options?.[0] && !('junk' in (leadA.customFields ?? {})), 'lead created in company A with custom field', r.json);
r = await A.req('GET', '/api/leads');
check(r.json.data?.total === 1 && r.json.data.items[0].stage?.name, 'company A lists its lead with stage', r.json);
r = await B.req('GET', '/api/leads');
check(r.json.data?.total === 0, 'company B sees no leads from A', r.json);
r = await B.req('GET', `/api/leads/${leadA?.id}`);
check(r.status === 404, 'company B cannot open A\'s lead by id', r.json);
r = await B.req('PATCH', `/api/leads/${leadA?.id}`, { name: 'hacked' });
check(r.status === 404, 'company B cannot edit A\'s lead', r.json);
const stageB = pipeB?.stages?.[1]?.id;
r = await A.req('PATCH', `/api/leads/${leadA?.id}`, { stageId: stageB });
check(r.status === 400, 'cannot move a lead into another company\'s stage', r.json);
const lost = pipeA?.stages?.find((s) => s.kind === 'LOST');
r = await A.req('PATCH', `/api/leads/${leadA?.id}`, { stageId: lost?.id });
check(r.status === 400, 'lost stage needs a reason', r.json);
const won = pipeA?.stages?.find((s) => s.kind === 'WON');
r = await A.req('PATCH', `/api/leads/${leadA?.id}`, { stageId: won?.id, note: 'Booked unit' });
check(r.status === 200 && r.json.data?.wonAt, 'moving to won stage sets wonAt', r.json);
r = await A.req('PATCH', `/api/leads/${leadA?.id}`, { assignedToId: meA?.user?.id ?? meA?.id });
check(r.status === 200, 'assign lead to own admin', r.json);
r = await A.req('POST', `/api/leads/${leadA?.id}/follow-ups`, { dueAt: new Date(Date.now() + 3600e3).toISOString(), notes: 'Call back' });
check(r.status === 201, 'follow-up scheduled', r.json);
r = await A.req('GET', `/api/leads/${leadA?.id}`);
check(r.json.data?.activities?.length >= 3, 'lead activity timeline recorded', r.json.data?.activities?.map((a) => a.content));

// --- Invitations / team ---
r = await A.req('POST', '/api/invitations', { email: cEmail, role: 'SALES' });
const invUrl = r.json.data?.url;
check(r.status === 201 && invUrl?.includes('/invite/'), 'admin creates invite link', r.json);
const token = invUrl?.split('/invite/')[1];
r = await anon.req('GET', `/invite/${token}`);
check(r.status === 200 && r.text.includes('Skyline Realty'), 'invite page renders for anonymous visitor', r.status);
r = await C.req('POST', '/api/invitations/accept', { token, name: 'Chitra Rep', password: cPw });
check(r.status === 200 || r.status === 201, 'invitee accepts and is signed in', r.json);
r = await C.req('POST', '/api/invitations/accept', { token, name: 'Again', password: cPw });
check(r.status >= 400, 'invite cannot be reused', r.json);
r = await C.req('GET', '/api/auth/me');
check(r.json.data?.role === 'SALES' && r.json.data?.organization?.name === 'Skyline Realty', 'invitee is SALES in company A', r.json);
r = await C.req('GET', '/api/leads');
check(r.status === 200 && r.json.data?.total === 0, 'sales rep only sees own leads', r.json);
r = await C.req('POST', '/api/leads', { name: 'Own lead', email: 'buyer@example.test' });
check(r.status === 201 && r.json.data?.assignedToId, 'sales rep creates own lead', r.json);
r = await A.req('POST', '/api/leads', { name: 'Auto assigned', phone: '9000000000' });
check(r.status === 201 && r.json.data?.assignedToId && r.json.data.assignedToId !== (meA?.user?.id), 'admin lead auto-assigned to sales rep', r.json);
r = await C.req('PATCH', '/api/org', { name: 'Taken over' });
check(r.status === 403, 'sales rep cannot change company settings', r.json);
r = await A.req('PATCH', `/api/leads/${leadA?.id}`, { assignedToId: (await B.req('GET', '/api/auth/me')).json.data?.user?.id });
check(r.status === 400, 'cannot assign a lead to someone outside the company', r.json);

r = await A.req('GET', '/api/team');
const members = r.json.data ?? [];
const selfM = members.find?.((m) => m.role === 'ADMIN');
check(Array.isArray(members) && members.length === 2, 'team lists 2 members', r.json);
r = await A.req('PATCH', `/api/team/${selfM?.id}`, { role: 'SALES' });
check(r.status >= 400, 'admin cannot demote themselves', r.json);
const repM = members.find?.((m) => m.role === 'SALES');
r = await A.req('PATCH', `/api/team/${repM?.id}`, { status: 'DISABLED' });
check(r.status === 200, 'admin disables the rep', r.json);
r = await C.req('GET', '/api/auth/me');
check(r.status === 401, 'disabled rep is signed out immediately', r.status);
await A.req('PATCH', `/api/team/${repM?.id}`, { status: 'ACTIVE' });

// --- Multi-company membership + switching ---
r = await B.req('POST', '/api/invitations', { email: aEmail, role: 'FINANCE' });
const tok2 = r.json.data?.url?.split('/invite/')[1];
r = await A.req('POST', '/api/invitations/accept', { token: tok2, password: 'wrong-password-123' });
check(r.status >= 400, 'existing user must give their real password to join', r.json);
r = await A.req('POST', '/api/invitations/accept', { token: tok2, password: aPw });
check(r.status < 300, 'existing user joins second company', r.json);
r = await A.req('GET', '/api/auth/me');
check(r.json.data?.organization?.name === 'Bright Coaching' && r.json.data?.role === 'FINANCE' && r.json.data?.companies?.length === 2, 'now working in company B as finance, 2 companies listed', r.json);
r = await A.req('GET', '/api/leads');
check(r.status === 403 || r.json.data?.total === 0, 'in company B, A\'s leads are not visible', r.json);
const orgAId = meA?.organization?.id;
r = await A.req('POST', '/api/auth/switch-org', { organizationId: orgAId });
check(r.status === 200, 'switch back to company A', r.json);
r = await A.req('GET', '/api/auth/me');
check(r.json.data?.organization?.id === orgAId && r.json.data?.role === 'ADMIN', 'back in A as admin', r.json);
r = await C.req('POST', '/api/auth/login', { email: cEmail, password: cPw });
r = await C.req('POST', '/api/auth/switch-org', { organizationId: (await B.req('GET', '/api/auth/me')).json.data?.organization?.id });
check(r.status === 403, 'cannot switch into a company you are not in', r.json);

// --- Settings ---
r = await A.req('PATCH', '/api/org', { currency: 'AED', country: 'AE', timezone: 'Asia/Dubai', taxSystem: 'VAT', terminology: { lead: { one: 'Prospect', many: 'Prospects' }, client: { one: 'Buyer', many: 'Buyers' }, project: { one: 'Booking', many: 'Bookings' }, task: { one: 'Task', many: 'Tasks' } } });
check(r.status === 200, 'admin changes currency, tax, wording', r.json);
r = await A.req('PATCH', '/api/org', { timezone: 'Mars/Olympus' });
check(r.status === 400, 'invalid time zone rejected', r.json);
r = await A.req('PATCH', '/api/org', { enabledModules: ['leads', 'clients'] });
check(r.status === 200, 'modules switched to leads + clients', r.json);
r = await A.req('POST', '/api/custom-fields', { entity: 'LEAD', label: 'Loan needed', type: 'CHECKBOX' });
check(r.status === 201 && r.json.data?.key === 'loan_needed', 'custom field added with slug key', r.json);
r = await A.req('POST', '/api/custom-fields', { entity: 'LEAD', label: 'Floor', type: 'SELECT', options: [] });
check(r.status === 400, 'dropdown without options refused', r.json);
const stages = pipeA.stages.map((s) => ({ id: s.id, name: s.name, kind: s.kind, probability: s.probability }));
r = await A.req('PUT', `/api/pipelines/${pipeA.id}/stages`, { stages: [...stages.slice(0, 1), { name: 'Loan approval', kind: 'OPEN', probability: 70 }, ...stages.slice(1)] });
check(r.status === 200, 'pipeline stage added', r.json);
r = await A.req('PUT', `/api/pipelines/${pipeA.id}/stages`, { stages: stages.filter((s) => s.kind !== 'WON') });
check(r.status === 400, 'pipeline without won stage refused (or stage with leads kept)', r.json);
r = await B.req('PUT', `/api/pipelines/${pipeA.id}/stages`, { stages });
check(r.status === 404 || r.status === 403, 'company B cannot edit A\'s pipeline', r.json);

// --- Pages ---
for (const p of ['/dashboard', '/leads', '/settings', '/settings?tab=team', '/settings?tab=pipeline', '/settings?tab=fields', '/settings?tab=modules', '/settings?tab=plan', '/clients']) {
  r = await A.req('GET', p);
  check(r.status === 200 && !/Application error|Unhandled Runtime Error/.test(r.text), `page ${p} renders`, r.status + ' ' + r.text.slice(0, 200));
}
r = await A.req('GET', '/leads');
check(r.text.includes('Prospects'), 'leads page uses custom wording', '');
check(/AED|د\.إ/.test(r.text), 'leads page shows AED money', '');
r = await A.req('GET', '/projects');
check(r.status === 307 || r.status === 308 || r.status === 302, 'switched-off module redirects', r.status + ' ' + r.location);
r = await anon.req('GET', '/dashboard');
check([302, 307].includes(r.status) && r.location?.includes('/login'), 'anonymous user redirected to login', r.status + ' ' + r.location);
r = await anon.req('GET', '/');
check(r.status === 200 && r.text.includes('CRM for Indian small businesses'), 'anonymous visitor sees the landing page at /', r.status);
r = await A.req('GET', '/');
check([302, 307].includes(r.status) && !r.location?.includes('/login'), 'signed-in user at / goes into the app', r.status + ' ' + r.location);
r = await anon.req('POST', '/api/leads', { name: 'x', phone: '1' });
check(r.status === 401, 'anonymous API call is 401', r.status);
r = await fetch(BASE + '/api/leads', { method: 'POST', headers: { cookie: A.cookie, origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{"name":"x","phone":"1"}' });
check(r.status === 403, 'cross-origin POST blocked', r.status);

console.log(`\n${failures === 0 ? 'ALL PASSED' : failures + ' FAILED'}`);
process.exitCode = failures ? 1 : 0;
