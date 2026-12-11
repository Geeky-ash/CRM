import { HttpError, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { localDateString } from '@/lib/dates';
import { csvResponse, toCsv } from '@/lib/page';
import { hasPermission } from '@/lib/permissions';
import { reportsFor, totalsRow } from '@/lib/reports';

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** GET /api/reports/export?report=&from=&to= — a report as CSV. report=audit exports the audit log. */
export const GET = route(async (request) => {
  const auth = await requireModuleApi('/reports', 'reports.view');
  const url = new URL(request.url);
  const today = localDateString(new Date(), auth.org.timezone);
  const from = ISO.test(url.searchParams.get('from') ?? '') ? url.searchParams.get('from')! : `${today.slice(0, 7)}-01`;
  const to = ISO.test(url.searchParams.get('to') ?? '') ? url.searchParams.get('to')! : today;
  const key = url.searchParams.get('report');

  if (key === 'audit') {
    if (!hasPermission(auth.role, 'audit.view')) throw new HttpError(403, 'You cannot view the audit log.');
    const logs = await auth.db.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 10_000, include: { actor: { select: { name: true, email: true } } } });
    return csvResponse('audit-log.csv', toCsv(['When (UTC)', 'Who', 'Action', 'Entity', 'Summary', 'IP'], logs.map((l) => [l.createdAt.toISOString(), l.actor ? `${l.actor.name} <${l.actor.email}>` : 'System', l.action, l.entity, l.summary, l.ip])));
  }
  const def = reportsFor(auth).find((r) => r.key === key);
  if (!def) throw new HttpError(404, 'Unknown report.');
  const result = await def.run(auth, { from, to });
  const total = totalsRow(result);
  return csvResponse(`${def.key}-${from}-to-${to}.csv`, toCsv(result.head, total ? [...result.rows, total] : result.rows));
});
