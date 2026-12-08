import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { financialYear, istDateString } from '../src/lib/dates';
import { computeTotals, gstModeFor, splitByPercent } from '../src/lib/gst';
import { CreateLeadSchema } from '../src/lib/leads/schemas';
import { formatDocumentNumber } from '../src/lib/numbering';
import { hasPermission, PERMISSIONS, ROLE_PERMISSIONS } from '../src/lib/permissions';
import { signSession, verifySession } from '../src/lib/session';

describe('sessions', () => {
  it('accepts its own token and rejects a tampered one', async () => {
    const token = await signSession({ sub: 'u1', role: 'SALES', tv: 0 });
    assert.deepEqual(await verifySession(token), { sub: 'u1', role: 'SALES', tv: 0 });
    const [h, p, s] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ sub: 'u1', role: 'ADMIN', tv: 0 })).toString('base64url');
    assert.equal(await verifySession(`${h}.${forged}.${s}`), null);
    assert.equal(await verifySession(`${h}.${p}.x${s}`), null);
  });

  it('rejects an expired token', async () => {
    const token = await signSession({ sub: 'u1', role: 'SALES', tv: 0 }, -10);
    assert.equal(await verifySession(token), null);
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

describe('GST', () => {
  it('splits intra-state tax into equal CGST and SGST', () => {
    const t = computeTotals([{ quantity: 1, unitPrice: '10000', gstRate: 18 }], 'INTRA_STATE');
    assert.equal(t.subtotal.toString(), '10000');
    assert.equal(t.cgst.toString(), '900');
    assert.equal(t.sgst.toString(), '900');
    assert.equal(t.total.toString(), '11800');
  });
  it('uses IGST across states and applies discount before tax', () => {
    const t = computeTotals([{ quantity: 2, unitPrice: '500', gstRate: 18 }], 'INTER_STATE', '100');
    assert.equal(t.igst.toString(), '162');
    assert.equal(t.total.toString(), '1062');
  });
  it('keeps odd paise exact', () => {
    const t = computeTotals([{ quantity: 1, unitPrice: '0.05', gstRate: 18 }], 'INTRA_STATE');
    assert.equal(t.cgst.add(t.sgst).toString(), t.taxTotal.toString());
  });
  it('picks the mode from state codes', () => {
    assert.equal(gstModeFor('27', '27'), 'INTRA_STATE');
    assert.equal(gstModeFor('27', '29'), 'INTER_STATE');
    assert.equal(gstModeFor('27', null), 'INTRA_STATE');
  });
  it('splits milestones so the parts add up exactly', () => {
    const parts = splitByPercent('100001', [40, 35, 25]);
    assert.equal(parts.reduce((a, b) => a.add(b)).toString(), '100001');
  });
});

describe('dates and numbering', () => {
  it('uses the Indian financial year', () => {
    assert.equal(financialYear(new Date('2027-03-31T12:00:00+05:30')), '2026-27');
    assert.equal(financialYear(new Date('2027-04-01T00:30:00+05:30')), '2027-28');
  });
  it('reads calendar dates in India time', () => {
    assert.equal(istDateString(new Date('2026-12-08T20:00:00Z')), '2026-12-09');
  });
  it('formats document numbers', () => {
    assert.equal(formatDocumentNumber('INV', '2026-27', 7, 'SI'), 'SI/2026-27/INV-0007');
  });
});

describe('lead input', () => {
  it('needs an email or a phone', () => {
    assert.equal(CreateLeadSchema.safeParse({ name: 'Asha' }).success, false);
    assert.equal(CreateLeadSchema.safeParse({ name: 'Asha', phone: '9876543210' }).success, true);
  });
  it('keeps deal value as an exact string and rejects junk', () => {
    const ok = CreateLeadSchema.parse({ name: 'A', phone: '9876543210', dealValue: 125000.5 });
    assert.equal(ok.dealValue, '125000.5');
    assert.equal(CreateLeadSchema.safeParse({ name: 'A', phone: '1', dealValue: '1e9' }).success, false);
  });
});
