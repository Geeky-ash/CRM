import { LeadSource } from '@prisma/client';
import { z } from 'zod';
import { HttpError, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { parseCsv } from '@/lib/csv';
import { leastLoadedSalesRep } from '@/lib/leads/assign';
import { defaultPipeline } from '@/lib/leads/pipeline';
import { SOURCE_LABELS } from '@/lib/leads/schemas';
import { logAudit } from '@/lib/page';
import { hasPermission } from '@/lib/permissions';

const MAX_ROWS = 5000;

/** Header names people actually use, mapped to our fields. */
const ALIASES: Record<string, string[]> = {
  name: ['name', 'full name', 'contact', 'contact name', 'lead name', 'customer name'],
  email: ['email', 'email address', 'e-mail', 'mail'],
  phone: ['phone', 'mobile', 'phone number', 'mobile number', 'contact number', 'whatsapp', 'cell'],
  company: ['company', 'company name', 'organisation', 'organization', 'business', 'firm'],
  requirements: ['requirements', 'requirement', 'notes', 'note', 'message', 'details', 'description', 'comments'],
  dealValue: ['deal value', 'value', 'amount', 'budget', 'deal amount', 'expected value'],
  stage: ['stage', 'status', 'pipeline stage'],
  source: ['source', 'lead source', 'channel'],
};

const Body = z.object({
  csv: z.string().min(1, 'Choose a CSV file').max(5_000_000, 'The file is too large (5 MB max).'),
  source: z.enum(LeadSource).default('OTHER'),
  dryRun: z.boolean().default(false),
});

const digits = (s: string) => s.replace(/\D/g, '');

/**
 * POST /api/leads/import { csv, source, dryRun } — bulk import from a spreadsheet. Rows whose phone
 * (last 10 digits) or email already exist are skipped, so the same file can be imported twice
 * safely. Leads are shared out to sales staff like new leads, but no welcome automations fire.
 */
export const POST = route(async (request) => {
  const auth = await requireModuleApi('/leads', 'leads.create');
  const { db, org, user } = auth;
  const input = await parseBody(request, Body);
  const rows = parseCsv(input.csv);
  if (rows.length < 2) throw new HttpError(400, 'The file needs a header row and at least one lead.');
  if (rows.length - 1 > MAX_ROWS) throw new HttpError(400, `Import up to ${MAX_ROWS} leads at a time; this file has ${rows.length - 1}.`);

  const head = rows[0].map((h) => h.trim().toLowerCase().replace(/[_*]/g, ' ').replace(/\s+/g, ' '));
  const col = Object.fromEntries(Object.entries(ALIASES).map(([k, names]) => [k, head.findIndex((h) => names.includes(h))])) as Record<keyof typeof ALIASES, number>;
  if (col.name < 0) throw new HttpError(400, `No "Name" column found. Columns seen: ${rows[0].join(', ')}`);

  const pipeline = await defaultPipeline(db, org.id);
  const openStage = pipeline.stages.find((s) => s.kind === 'OPEN')!;
  const sourceByLabel = new Map<string, LeadSource>([
    ...Object.entries(SOURCE_LABELS).map(([k, v]) => [v.toLowerCase(), k as LeadSource] as [string, LeadSource]),
    ...Object.keys(SOURCE_LABELS).map((k) => [k.toLowerCase(), k as LeadSource] as [string, LeadSource]),
  ]);

  // Existing contacts, to skip duplicates (also within the file itself).
  const existing = await db.lead.findMany({ select: { phone: true, email: true } });
  const seenPhones = new Set(existing.map((e) => digits(e.phone ?? '').slice(-10)).filter((p) => p.length >= 10));
  const seenEmails = new Set(existing.map((e) => e.email?.toLowerCase()).filter(Boolean) as string[]);

  const errors: { row: number; error: string }[] = [];
  const toCreate: { name: string; email: string | null; phone: string | null; company: string | null; requirements: string | null; dealValue: string; stageId: string; source: LeadSource }[] = [];
  let skipped = 0;
  const cell = (r: string[], k: keyof typeof ALIASES) => (col[k] >= 0 ? (r[col[k]] ?? '').trim() : '');

  rows.slice(1).forEach((r, i) => {
    const line = i + 2;
    const name = cell(r, 'name').slice(0, 120);
    if (!name) return errors.push({ row: line, error: 'Name is empty' });
    const email = cell(r, 'email').toLowerCase().slice(0, 200) || null;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return errors.push({ row: line, error: `Email "${email}" is not valid` });
    const phoneRaw = cell(r, 'phone').slice(0, 30) || null;
    const phone10 = digits(phoneRaw ?? '').slice(-10);
    if ((phone10.length >= 10 && seenPhones.has(phone10)) || (email && seenEmails.has(email))) {
      skipped++;
      return;
    }
    const valueRaw = cell(r, 'dealValue').replace(/[^\d.]/g, '');
    const dealValue = /^\d{1,12}(\.\d{1,2})?$/.test(valueRaw) ? valueRaw : '0';
    const stageName = cell(r, 'stage').toLowerCase();
    const stage = (stageName && pipeline.stages.find((s) => s.name.toLowerCase() === stageName)) || openStage;
    const source = sourceByLabel.get(cell(r, 'source').toLowerCase()) ?? input.source;
    if (phone10.length >= 10) seenPhones.add(phone10);
    if (email) seenEmails.add(email);
    toCreate.push({ name, email, phone: phoneRaw, company: cell(r, 'company').slice(0, 160) || null, requirements: cell(r, 'requirements').slice(0, 5000) || null, dealValue, stageId: stage.id, source });
  });

  if (input.dryRun) return ok({ wouldCreate: toCreate.length, skipped, errors: errors.slice(0, 50), errorCount: errors.length, columns: Object.fromEntries(Object.entries(col).map(([k, v]) => [k, v >= 0 ? rows[0][v] : null])) });

  // Share out to sales reps, least loaded first, as each lead is added.
  const canAssign = hasPermission(auth.role, 'leads.assign');
  const reps = canAssign ? await db.membership.findMany({ where: { role: 'SALES', status: 'ACTIVE', user: { active: true } }, select: { userId: true } }) : [];
  const load = new Map<string, number>();
  if (reps.length) {
    const counts = await db.lead.groupBy({ by: ['assignedToId'], where: { assignedToId: { in: reps.map((r) => r.userId) }, stage: { kind: 'OPEN' } }, _count: { _all: true } });
    reps.forEach((r) => load.set(r.userId, counts.find((c) => c.assignedToId === r.userId)?._count._all ?? 0));
  }
  const fallback = canAssign ? ((await leastLoadedSalesRep(db, org.id))?.id ?? user.id) : user.id;
  const pick = () => {
    if (!load.size) return fallback;
    const [id] = [...load.entries()].reduce((a, b) => (b[1] < a[1] ? b : a));
    load.set(id, load.get(id)! + 1);
    return id;
  };
  const stageKind = new Map(pipeline.stages.map((s) => [s.id, s.kind]));

  let created = 0;
  for (let i = 0; i < toCreate.length; i += 500) {
    const batch = toCreate.slice(i, i + 500).map((l) => ({
      ...l,
      organizationId: org.id,
      pipelineId: pipeline.id,
      assignedToId: pick(),
      wonAt: stageKind.get(l.stageId) === 'WON' ? new Date() : null,
    }));
    const res = await db.lead.createMany({ data: batch });
    created += res.count;
  }
  await logAudit(db, auth, request, { action: 'IMPORT', entity: 'Lead', entityId: org.id, summary: `Imported ${created} ${org.terms.lead.many.toLowerCase()} (${skipped} duplicates skipped, ${errors.length} rows with errors)` });
  return ok({ created, skipped, errors: errors.slice(0, 50), errorCount: errors.length });
});
