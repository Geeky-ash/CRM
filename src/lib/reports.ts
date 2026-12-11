/**
 * Department reports. Each report returns plain rows, so the same definition feeds the on-screen
 * table and the CSV export. Ranges are calendar days in the company's time zone.
 */
import type { AuthContext } from '@/lib/auth';
import { addDays, dateOnly } from '@/lib/dates';
import { isModuleEnabled, type ModuleKey } from '@/lib/modules';
import { zonedStart } from '@/lib/sales';
import type { TaxLine } from '@/lib/tax';

export type Cell = string | number | null;
export interface ReportResult {
  head: string[];
  rows: Cell[][];
  /** Column indexes holding amounts of money (formatted on screen, raw in CSV). */
  money?: number[];
  /** Totals row for these column indexes. */
  totals?: number[];
  note?: string;
}

export interface Range {
  from: string; // YYYY-MM-DD inclusive
  to: string; // YYYY-MM-DD inclusive
}

interface ReportDef {
  key: string;
  group: 'Sales' | 'Marketing' | 'Projects' | 'HR' | 'Finance';
  label: string;
  module: ModuleKey;
  run: (auth: AuthContext, r: Range) => Promise<ReportResult>;
}

const days = (r: Range) => ({ gte: dateOnly(r.from), lt: addDays(dateOnly(r.to), 1) });
const moments = (auth: AuthContext, r: Range) => ({ gte: zonedStart(dateOnly(r.from), auth.org.timezone), lt: zonedStart(addDays(dateOnly(r.to), 1), auth.org.timezone) });
const n = (v: { toString(): string } | null | undefined) => Number(v ?? 0);
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);
const human = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, ' ');
const round2 = (v: number) => Math.round(v * 100) / 100;

async function names(auth: AuthContext) {
  const m = await auth.db.membership.findMany({ select: { userId: true, user: { select: { name: true } } } });
  return new Map(m.map((x) => [x.userId, x.user.name]));
}

export const REPORTS: ReportDef[] = [
  {
    key: 'lead-sources',
    group: 'Sales',
    label: 'Leads by source',
    module: 'leads',
    async run(auth, r) {
      const where = { createdAt: moments(auth, r) };
      const [all, won] = await Promise.all([
        auth.db.lead.groupBy({ by: ['source'], where, _count: true }),
        auth.db.lead.groupBy({ by: ['source'], where: { ...where, wonAt: { not: null } }, _count: true, _sum: { dealValue: true } }),
      ]);
      const rows = all
        .map((a) => {
          const w = won.find((x) => x.source === a.source);
          return [human(a.source), a._count, w?._count ?? 0, pct(w?._count ?? 0, a._count), n(w?._sum.dealValue)];
        })
        .sort((a, b) => (b[1] as number) - (a[1] as number));
      return { head: ['Source', 'Leads', 'Won', 'Conversion %', 'Won value'], rows, money: [4], totals: [1, 2, 4], note: `${auth.org.terms.lead.many} created in the period, and how many of them are won so far.` };
    },
  },
  {
    key: 'lead-owners',
    group: 'Sales',
    label: 'Performance by owner',
    module: 'leads',
    async run(auth, r) {
      const [created, won, who] = await Promise.all([
        auth.db.lead.groupBy({ by: ['assignedToId'], where: { createdAt: moments(auth, r) }, _count: true }),
        auth.db.lead.groupBy({ by: ['assignedToId'], where: { wonAt: moments(auth, r) }, _count: true, _sum: { dealValue: true } }),
        names(auth),
      ]);
      const ids = [...new Set([...created.map((c) => c.assignedToId), ...won.map((w) => w.assignedToId)])];
      const rows = ids
        .map((id) => {
          const c = created.find((x) => x.assignedToId === id)?._count ?? 0;
          const w = won.find((x) => x.assignedToId === id);
          return [id ? (who.get(id) ?? 'Former member') : 'Unassigned', c, w?._count ?? 0, n(w?._sum.dealValue)];
        })
        .sort((a, b) => (b[3] as number) - (a[3] as number));
      return { head: ['Owner', 'New leads', 'Deals won', 'Won value'], rows, money: [3], totals: [1, 2, 3], note: 'New = assigned leads created in the period; won = deals closed in the period.' };
    },
  },
  {
    key: 'pipeline',
    group: 'Sales',
    label: 'Open pipeline by stage',
    module: 'leads',
    async run(auth) {
      const [stages, counts] = await Promise.all([
        auth.db.pipelineStage.findMany({ orderBy: [{ pipelineId: 'asc' }, { sortOrder: 'asc' }] }),
        auth.db.lead.groupBy({ by: ['stageId'], _count: true, _sum: { dealValue: true } }),
      ]);
      const rows = stages.map((s) => {
        const c = counts.find((x) => x.stageId === s.id);
        return [s.name, human(s.kind), c?._count ?? 0, n(c?._sum.dealValue), s.probability, round2((n(c?._sum.dealValue) * s.probability) / 100)];
      });
      return { head: ['Stage', 'Kind', 'Leads', 'Value', 'Probability %', 'Weighted'], rows, money: [3, 5], totals: [2, 3, 5], note: 'Where every lead stands today (not limited to the period).' };
    },
  },
  {
    key: 'campaigns',
    group: 'Marketing',
    label: 'Campaign results',
    module: 'marketing',
    async run(auth, r) {
      const [campaigns, leads, won] = await Promise.all([
        auth.db.adCampaign.findMany({ orderBy: { name: 'asc' } }),
        auth.db.lead.groupBy({ by: ['campaignId'], where: { createdAt: moments(auth, r), campaignId: { not: null } }, _count: true }),
        auth.db.lead.groupBy({ by: ['campaignId'], where: { createdAt: moments(auth, r), campaignId: { not: null }, wonAt: { not: null } }, _count: true, _sum: { dealValue: true } }),
      ]);
      const rows = campaigns.map((c) => {
        const l = leads.find((x) => x.campaignId === c.id)?._count ?? 0;
        const w = won.find((x) => x.campaignId === c.id);
        return [c.name, human(c.status), n(c.spend), c.impressions, c.clicks, l, w?._count ?? 0, l ? round2(n(c.spend) / l) : null, n(w?._sum.dealValue)];
      });
      return { head: ['Campaign', 'Status', 'Spend', 'Impressions', 'Clicks', 'Leads', 'Won', 'Cost per lead', 'Won value'], rows, money: [2, 7, 8], totals: [2, 3, 4, 5, 6, 8], note: 'Spend and clicks are lifetime figures from the last sync; leads are those created in the period.' };
    },
  },
  {
    key: 'projects',
    group: 'Projects',
    label: 'Project status',
    module: 'projects',
    async run(auth) {
      const todayD = dateOnly(new Intl.DateTimeFormat('en-CA', { timeZone: auth.org.timezone }).format(new Date()));
      const projects = await auth.db.project.findMany({
        where: { status: { notIn: ['CANCELLED'] } },
        orderBy: { targetDate: 'asc' },
        include: { client: { select: { companyName: true } }, manager: { select: { name: true } }, tasks: { select: { status: true, dueDate: true, loggedHours: true } } },
      });
      const rows = projects.map((p) => {
        const done = p.tasks.filter((t) => t.status === 'COMPLETED').length;
        const overdue = p.tasks.filter((t) => t.status !== 'COMPLETED' && t.dueDate && t.dueDate < todayD).length;
        return [p.title, p.client.companyName, p.manager?.name ?? '—', human(p.status), human(p.health), `${done}/${p.tasks.length}`, overdue, round2(p.tasks.reduce((a, t) => a + n(t.loggedHours), 0)), p.targetDate ? p.targetDate.toISOString().slice(0, 10) : null, n(p.budget)];
      });
      return { head: ['Project', 'Client', 'Manager', 'Status', 'Health', 'Tasks done', 'Overdue tasks', 'Hours logged', 'Target date', 'Value'], rows, money: [9], totals: [6, 7, 9] };
    },
  },
  {
    key: 'workload',
    group: 'Projects',
    label: 'Workload by person',
    module: 'projects',
    async run(auth) {
      const todayD = dateOnly(new Intl.DateTimeFormat('en-CA', { timeZone: auth.org.timezone }).format(new Date()));
      const [tasks, who] = await Promise.all([auth.db.task.findMany({ where: { assignedToId: { not: null } }, select: { assignedToId: true, status: true, dueDate: true, loggedHours: true, estimatedHours: true } }), names(auth)]);
      const by = new Map<string, Cell[]>();
      for (const t of tasks) {
        const row = by.get(t.assignedToId!) ?? [who.get(t.assignedToId!) ?? 'Former member', 0, 0, 0, 0, 0];
        if (t.status === 'COMPLETED') (row[3] as number)++;
        else {
          (row[1] as number)++;
          if (t.dueDate && t.dueDate < todayD) (row[2] as number)++;
          row[5] = round2((row[5] as number) + Math.max(0, n(t.estimatedHours) - n(t.loggedHours)));
        }
        row[4] = round2((row[4] as number) + n(t.loggedHours));
        by.set(t.assignedToId!, row);
      }
      return { head: ['Person', 'Open tasks', 'Overdue', 'Done', 'Hours logged', 'Hours left (estimate)'], rows: [...by.values()].sort((a, b) => (b[1] as number) - (a[1] as number)), totals: [1, 2, 3, 4, 5] };
    },
  },
  {
    key: 'attendance',
    group: 'HR',
    label: 'Attendance summary',
    module: 'hr',
    async run(auth, r) {
      const [logs, leaves, members] = await Promise.all([
        auth.db.attendanceLog.findMany({ where: { date: days(r) }, select: { userId: true, exception: true, workedMinutes: true } }),
        auth.db.leaveRequest.findMany({ where: { status: 'APPROVED', startDate: { lte: dateOnly(r.to) }, endDate: { gte: dateOnly(r.from) } }, select: { userId: true, type: true, days: true, hours: true } }),
        auth.db.membership.findMany({ where: { status: 'ACTIVE', role: { not: 'CLIENT' } }, select: { userId: true, user: { select: { name: true } } }, orderBy: { user: { name: 'asc' } } }),
      ]);
      const rows = members.map((m) => {
        const l = logs.filter((x) => x.userId === m.userId);
        const lv = leaves.filter((x) => x.userId === m.userId);
        const count = (e: string) => l.filter((x) => x.exception === e).length;
        return [
          m.user.name,
          l.length,
          count('LATE'),
          count('HALF_DAY'),
          count('MISSING_CHECKOUT'),
          round2(l.reduce((a, x) => a + x.workedMinutes, 0) / 60),
          lv.filter((x) => x.type !== 'PERMISSION').reduce((a, x) => a + n(x.days), 0),
          lv.filter((x) => x.type === 'PERMISSION').reduce((a, x) => a + n(x.hours), 0),
        ];
      });
      return { head: ['Person', 'Days present', 'Late', 'Half days', 'No check-out', 'Hours worked', 'Leave days', 'Permission hours'], rows, totals: [1, 2, 3, 4, 5, 6, 7], note: 'Leave that overlaps the period is counted in full.' };
    },
  },
  {
    key: 'revenue',
    group: 'Finance',
    label: 'Invoiced and collected by month',
    module: 'finance',
    async run(auth, r) {
      const [invoices, payments] = await Promise.all([
        auth.db.invoice.findMany({ where: { issueDate: days(r), status: { notIn: ['DRAFT', 'CANCELLED'] } }, select: { issueDate: true, subtotal: true, discount: true, taxTotal: true, total: true } }),
        auth.db.payment.findMany({ where: { paidOn: days(r) }, select: { paidOn: true, amount: true } }),
      ]);
      const by = new Map<string, number[]>();
      const get = (m: string) => by.get(m) ?? by.set(m, [0, 0, 0, 0]).get(m)!;
      for (const i of invoices) {
        const row = get(i.issueDate.toISOString().slice(0, 7));
        row[0] += n(i.subtotal) - n(i.discount);
        row[1] += n(i.taxTotal);
        row[2] += n(i.total);
      }
      for (const p of payments) get(p.paidOn.toISOString().slice(0, 7))[3] += n(p.amount);
      const rows = [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([m, v]) => [m, ...v.map(round2)]);
      return { head: ['Month', 'Taxable value', 'Tax', 'Invoiced', 'Collected'], rows, money: [1, 2, 3, 4], totals: [1, 2, 3, 4] };
    },
  },
  {
    key: 'tax-register',
    group: 'Finance',
    label: 'Sales tax register (GST)',
    module: 'finance',
    async run(auth, r) {
      const invoices = await auth.db.invoice.findMany({ where: { issueDate: days(r), status: { notIn: ['DRAFT', 'CANCELLED'] } }, orderBy: { issueDate: 'asc' } });
      const rows = invoices.map((i) => {
        const tax = (name: string) => round2((i.taxBreakdown as unknown as TaxLine[]).filter((t) => t.name.startsWith(name)).reduce((a, t) => a + Number(t.amount), 0));
        return [i.number, i.issueDate.toISOString().slice(0, 10), i.billToName, i.billToTaxId, round2(n(i.subtotal) - n(i.discount)), tax('CGST'), tax('SGST'), tax('IGST'), round2(n(i.taxTotal) - tax('CGST') - tax('SGST') - tax('IGST')), n(i.total)];
      });
      return { head: ['Invoice', 'Date', 'Customer', 'GSTIN', 'Taxable value', 'CGST', 'SGST', 'IGST', 'Other tax', 'Total'], rows, money: [4, 5, 6, 7, 8, 9], totals: [4, 5, 6, 7, 8, 9], note: 'Issued invoices in the period, for filing returns.' };
    },
  },
  {
    key: 'aging',
    group: 'Finance',
    label: 'Receivables aging',
    module: 'finance',
    async run(auth) {
      const todayD = dateOnly(new Intl.DateTimeFormat('en-CA', { timeZone: auth.org.timezone }).format(new Date()));
      const open = await auth.db.invoice.findMany({ where: { status: { in: ['SENT', 'PARTIALLY_PAID', 'OVERDUE'] } }, select: { billToName: true, dueDate: true, total: true, amountPaid: true } });
      const by = new Map<string, number[]>();
      for (const i of open) {
        const row = by.get(i.billToName) ?? [0, 0, 0, 0, 0, 0];
        const late = Math.floor((todayD.getTime() - i.dueDate.getTime()) / 86_400_000);
        const bucket = late <= 0 ? 0 : late <= 30 ? 1 : late <= 60 ? 2 : late <= 90 ? 3 : 4;
        const due = n(i.total) - n(i.amountPaid);
        row[bucket] += due;
        row[5] += due;
        by.set(i.billToName, row);
      }
      const rows = [...by.entries()].sort((a, b) => b[1][5] - a[1][5]).map(([name, v]) => [name, ...v.map(round2)]);
      return { head: ['Customer', 'Not yet due', '1–30 days', '31–60 days', '61–90 days', 'Over 90 days', 'Total due'], rows, money: [1, 2, 3, 4, 5, 6], totals: [1, 2, 3, 4, 5, 6], note: 'As of today, by days past the due date.' };
    },
  },
  {
    key: 'cash-categories',
    group: 'Finance',
    label: 'Income and expenses by category',
    module: 'finance',
    async run(auth, r) {
      const rows = await auth.db.cashEntry.groupBy({ by: ['category', 'type'], where: { date: days(r) }, _sum: { amount: true }, _count: true });
      const by = new Map<string, number[]>();
      for (const x of rows) {
        const row = by.get(x.category) ?? [0, 0, 0];
        if (x.type === 'INCOME' || x.type === 'PAYMENT_IN') row[0] += n(x._sum.amount);
        else row[1] += n(x._sum.amount);
        row[2] += x._count;
        by.set(x.category, row);
      }
      return { head: ['Category', 'Money in', 'Money out', 'Entries'], rows: [...by.entries()].sort((a, b) => b[1][1] - a[1][1]).map(([c, v]) => [c, round2(v[0]), round2(v[1]), v[2]]), money: [1, 2], totals: [1, 2, 3] };
    },
  },
];

export function reportsFor(auth: AuthContext) {
  return REPORTS.filter((r) => isModuleEnabled(auth.org, r.module));
}

export function totalsRow(result: ReportResult): Cell[] | null {
  if (!result.totals?.length || result.rows.length === 0) return null;
  return result.head.map((_, i) => (i === 0 ? 'Total' : result.totals!.includes(i) ? round2(result.rows.reduce((a, r) => a + (Number(r[i]) || 0), 0)) : null));
}
