import { route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { leadScopeFor } from '@/lib/leads/access';
import { SOURCE_LABELS } from '@/lib/leads/schemas';
import { csvResponse, toCsv } from '@/lib/page';

/** GET /api/leads/export — every lead the member may see, as CSV. */
export const GET = route(async () => {
  const auth = await requireModuleApi('/leads', 'leads.export');
  const leads = await auth.db.lead.findMany({
    where: leadScopeFor(auth),
    orderBy: { createdAt: 'desc' },
    take: 20_000,
    include: { stage: { select: { name: true } }, assignedTo: { select: { name: true } } },
  });
  const csv = toCsv(
    ['Name', 'Company', 'Phone', 'Email', 'Stage', 'Source', 'Value', 'Quality', 'Owner', 'Created'],
    leads.map((l) => [l.name, l.company, l.phone, l.email, l.stage.name, SOURCE_LABELS[l.source], l.dealValue.toString(), l.quality, l.assignedTo?.name, l.createdAt.toISOString().slice(0, 10)])
  );
  return csvResponse(`${auth.org.terms.lead.many.toLowerCase()}.csv`, csv);
});
