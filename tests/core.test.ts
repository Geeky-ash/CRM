import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { z } from 'zod';
import { validateCustomFields, type FieldDef } from '../src/lib/custom-fields';
import { financialYear, localDateString } from '../src/lib/dates';
import { formatMoney } from '../src/lib/format';
import { CreateLeadSchema } from '../src/lib/leads/schemas';
import { MODULE_KEYS } from '../src/lib/module-keys';
import { isModuleEnabled, modulesFor } from '../src/lib/modules';
import { formatDocumentNumber } from '../src/lib/numbering';
import { hasPermission, PERMISSIONS, ROLE_PERMISSIONS } from '../src/lib/permissions';
import { planIncludes } from '../src/lib/plans';
import { signSession, verifySession } from '../src/lib/session';
import { computeTotals, isIntraState, splitByPercent } from '../src/lib/tax';
import { INDUSTRY_TEMPLATES } from '../src/lib/templates';
import { scopeArgs, TENANT_MODELS } from '../src/lib/tenant-db';
import { DEFAULT_TERMS, termsFor } from '../src/lib/terminology';

describe('sessions', () => {
  it('accepts its own token and rejects a tampered one', async () => {
    const token = await signSession({ sub: 'u1', org: 'o1', tv: 0 });
    assert.deepEqual(await verifySession(token), { sub: 'u1', org: 'o1', tv: 0 });
    const [h, p, s] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ sub: 'u1', org: 'o2', tv: 0 })).toString('base64url');
    assert.equal(await verifySession(`${h}.${forged}.${s}`), null);
    assert.equal(await verifySession(`${h}.${p}.x${s}`), null);
  });

  it('rejects an expired token', async () => {
    const token = await signSession({ sub: 'u1', org: 'o1', tv: 0 }, -10);
    assert.equal(await verifySession(token), null);
  });
});

describe('company isolation (tenantDb)', () => {
  it('knows which models belong to a company', () => {
    assert.ok(TENANT_MODELS.has('Lead'));
    assert.ok(TENANT_MODELS.has('Membership'));
    assert.ok(!TENANT_MODELS.has('User'));
    assert.ok(!TENANT_MODELS.has('Organization'));
  });
  it('adds the company to reads, updates and deletes', () => {
    assert.deepEqual(scopeArgs('A', 'Lead', 'findMany', { where: { name: 'x' } }), { where: { name: 'x', organizationId: 'A' } });
    assert.deepEqual(scopeArgs('A', 'Lead', 'count', undefined), { where: { organizationId: 'A' } });
    assert.deepEqual(scopeArgs('A', 'Lead', 'delete', { where: { id: '1' } }), { where: { id: '1', organizationId: 'A' } });
  });
  it('overrides a company id smuggled into a filter or a create', () => {
    assert.equal(scopeArgs('A', 'Lead', 'findFirst', { where: { organizationId: 'B' } }).where.organizationId, 'A');
    assert.equal(scopeArgs('A', 'Lead', 'create', { data: { organizationId: 'B', name: 'x' } }).data.organizationId, 'A');
    const many = scopeArgs('A', 'Lead', 'createMany', { data: [{ organizationId: 'B' }, {}] });
    assert.deepEqual(
      many.data.map((r: { organizationId: string }) => r.organizationId),
      ['A', 'A']
    );
    const up = scopeArgs('A', 'Setting', 'upsert', { where: { id: 1 }, create: { organizationId: 'B' }, update: {} });
    assert.equal(up.where.organizationId, 'A');
    assert.equal(up.create.organizationId, 'A');
  });
  it('never lets an update move a record to another company', () => {
    const a = scopeArgs('A', 'Lead', 'update', { where: { id: '1' }, data: { organizationId: 'B', name: 'x' } });
    assert.deepEqual(a, { where: { id: '1', organizationId: 'A' }, data: { name: 'x' } });
  });
  it('leaves global models alone', () => {
    assert.deepEqual(scopeArgs('A', 'User', 'findMany', { where: { email: 'e' } }), { where: { email: 'e' } });
  });
});

describe('permissions', () => {
  it('gives admin everything except the client portal', () => {
    for (const p of PERMISSIONS) assert.equal(hasPermission('ADMIN', p), p !== 'portal.use');
  });
  it('keeps sales to their own leads and money away from developers', () => {
    assert.ok(hasPermission('SALES', 'leads.view.own'));
    assert.ok(!hasPermission('SALES', 'leads.view.all'));
    assert.ok(!hasPermission('SALES', 'leads.assign'));
    assert.ok(!hasPermission('DEVELOPER', 'money.view'));
  });
  it('gives clients only the portal and chat', () => {
    assert.deepEqual([...ROLE_PERMISSIONS.CLIENT].sort(), ['chat.use', 'portal.use']);
  });
});

describe('plans and modules', () => {
  it('limits Starter to the core modules', () => {
    assert.ok(planIncludes('STARTER', 'leads'));
    assert.ok(!planIncludes('STARTER', 'projects'));
    assert.ok(planIncludes('GROWTH', 'projects'));
    assert.ok(planIncludes('TRIAL', 'assistant'));
  });
  it('shows a module only if the plan has it, the company switched it on and the role may open it', () => {
    const org = { plan: 'STARTER' as const, enabledModules: ['leads', 'projects'] };
    assert.ok(isModuleEnabled(org, 'leads'));
    assert.ok(!isModuleEnabled(org, 'projects'), 'not in plan');
    assert.ok(!isModuleEnabled(org, 'finance'), 'switched off');
    assert.ok(isModuleEnabled(org, 'settings'), 'always on');
    const keys = modulesFor('SALES', org).map((m) => m.key);
    assert.ok(keys.includes('leads'));
    assert.ok(!keys.includes('settings'));
  });
});

describe('industry templates', () => {
  for (const [industry, t] of Object.entries(INDUSTRY_TEMPLATES)) {
    it(`${industry} is complete and consistent`, () => {
      const kinds = new Set(t.stages.map((s) => s.kind));
      assert.ok(kinds.has('OPEN') && kinds.has('WON') && kinds.has('LOST'), 'needs open, won and lost stages');
      assert.equal(new Set(t.stages.map((s) => s.name)).size, t.stages.length, 'stage names unique');
      for (const m of t.modules) assert.ok((MODULE_KEYS as readonly string[]).includes(m), `unknown module ${m}`);
      const keys = t.fields.map((f) => `${f.entity}:${f.key}`);
      assert.equal(new Set(keys).size, keys.length, 'field keys unique per entity');
      const split = t.settings?.['project.milestoneSplit'] as { percent: number }[] | undefined;
      if (split) assert.equal(split.reduce((a, b) => a + b.percent, 0), 100);
    });
  }
});

describe('terminology', () => {
  it('fills gaps with defaults', () => {
    const t = termsFor({ lead: { one: 'Enquiry', many: 'Enquiries' }, client: { one: ' ' } });
    assert.equal(t.lead.many, 'Enquiries');
    assert.equal(t.client.one, 'Client');
    assert.deepEqual(termsFor(null), DEFAULT_TERMS);
  });
});

describe('custom fields', () => {
  const defs: FieldDef[] = [
    { key: 'budget', label: 'Budget', type: 'MONEY', options: [], required: true, archived: false },
    { key: 'bhk', label: 'Configuration', type: 'SELECT', options: ['1 BHK', '2 BHK'], required: false, archived: false },
    { key: 'visit', label: 'Visit date', type: 'DATE', options: [], required: false, archived: false },
    { key: 'old', label: 'Old', type: 'TEXT', options: [], required: true, archived: true },
  ];
  it('checks types, drops unknown keys and skips archived fields', () => {
    const v = validateCustomFields(defs, { budget: 4500000, bhk: '2 BHK', visit: '2026-12-20', junk: 1 });
    assert.deepEqual(v, { budget: '4500000', bhk: '2 BHK', visit: '2026-12-20' });
  });
  it('reports each bad field under its own key', () => {
    try {
      validateCustomFields(defs, { bhk: '5 BHK' });
      assert.fail('should throw');
    } catch (e) {
      assert.ok(e instanceof z.ZodError);
      const keys = Object.keys(z.flattenError(e).fieldErrors);
      assert.deepEqual(keys.sort(), ['customFields.bhk', 'customFields.budget']);
    }
  });
  it('merges partial updates with what is stored', () => {
    const v = validateCustomFields(defs, { bhk: '1 BHK' }, { budget: '100', bhk: '2 BHK' }, true);
    assert.deepEqual(v, { budget: '100', bhk: '1 BHK' });
  });
});

describe('tax', () => {
  it('splits intra-state GST into equal CGST and SGST', () => {
    const t = computeTotals([{ quantity: 1, unitPrice: '10000', taxRate: 18 }], { system: 'GST_IN', intraState: true });
    assert.equal(t.subtotal.toString(), '10000');
    assert.deepEqual(
      t.breakdown.map((b) => [b.name, b.rate, b.amount]),
      [
        ['CGST', '9', '900.00'],
        ['SGST', '9', '900.00'],
      ]
    );
    assert.equal(t.total.toString(), '11800');
  });
  it('uses IGST across states and applies discount before tax', () => {
    const t = computeTotals([{ quantity: 2, unitPrice: '500', taxRate: 18 }], { system: 'GST_IN', intraState: false }, '100');
    assert.deepEqual(t.breakdown, [{ name: 'IGST', rate: '18', amount: '162.00' }]);
    assert.equal(t.total.toString(), '1062');
  });
  it('handles VAT and no tax', () => {
    const vat = computeTotals([{ quantity: 1, unitPrice: '100', taxRate: 20 }], { system: 'VAT' });
    assert.equal(vat.breakdown[0].name, 'VAT');
    assert.equal(vat.total.toString(), '120');
    const none = computeTotals([{ quantity: 1, unitPrice: '100', taxRate: 18 }], { system: 'NONE' });
    assert.equal(none.total.toString(), '100');
    assert.equal(none.breakdown.length, 0);
  });
  it('keeps odd paise exact', () => {
    const t = computeTotals([{ quantity: 1, unitPrice: '0.05', taxRate: 18 }], { system: 'GST_IN' });
    const sum = t.breakdown.reduce((a, b) => a + Number(b.amount), 0);
    assert.equal(sum.toFixed(2), t.taxTotal.toFixed(2));
  });
  it('decides intra-state from state codes', () => {
    assert.ok(isIntraState('27', '27'));
    assert.ok(!isIntraState('27', '29'));
    assert.ok(isIntraState('27', null));
  });
  it('splits milestones so the parts add up exactly', () => {
    const parts = splitByPercent('100001', [40, 35, 25]);
    assert.equal(parts.reduce((a, b) => a.add(b)).toString(), '100001');
  });
});

describe('dates, money and numbering', () => {
  it('uses the Indian financial year in India and the calendar year elsewhere', () => {
    assert.equal(financialYear(new Date('2027-03-31T12:00:00+05:30')), '2026-27');
    assert.equal(financialYear(new Date('2027-04-01T00:30:00+05:30')), '2027-28');
    assert.equal(financialYear(new Date('2027-03-31T12:00:00Z'), 'US', 'America/New_York'), '2027');
  });
  it('reads calendar dates in the company time zone', () => {
    assert.equal(localDateString(new Date('2026-12-08T20:00:00Z'), 'Asia/Kolkata'), '2026-12-09');
    assert.equal(localDateString(new Date('2026-12-08T20:00:00Z'), 'America/New_York'), '2026-12-08');
  });
  it('formats money in the company currency', () => {
    assert.equal(formatMoney(123456, 'INR', 'IN'), '₹1,23,456');
    assert.equal(formatMoney(123456, 'USD', 'US'), '$123,456');
  });
  it('formats document numbers with an optional company prefix', () => {
    assert.equal(formatDocumentNumber('INV', '2026-27', 7), 'INV/2026-27/0007');
    assert.equal(formatDocumentNumber('INV', '2026-27', 7, 'ACME'), 'ACME/INV/2026-27/0007');
  });
});

describe('lead input', () => {
  it('needs an email or a phone', () => {
    assert.equal(CreateLeadSchema.safeParse({ name: 'Asha' }).success, false);
    assert.equal(CreateLeadSchema.safeParse({ name: 'Asha', phone: '9876543210' }).success, true);
  });
  it('keeps the value as an exact string and rejects junk', () => {
    const ok = CreateLeadSchema.parse({ name: 'A', phone: '9876543210', dealValue: 125000.5 });
    assert.equal(ok.dealValue, '125000.5');
    assert.equal(CreateLeadSchema.safeParse({ name: 'A', phone: '1', dealValue: '1e9' }).success, false);
  });
  it('accepts the new sources and treats empty form values as missing', () => {
    const ok = CreateLeadSchema.parse({ name: 'A', phone: '98', source: 'WALK_IN', dealValue: '', assignedToId: '' });
    assert.equal(ok.source, 'WALK_IN');
    assert.equal(ok.dealValue, undefined);
    assert.equal(ok.assignedToId, undefined);
  });
});
