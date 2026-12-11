import type { AuthContext } from '@/lib/auth';
import { leadScopeFor } from '@/lib/leads/access';
import { modulesFor } from '@/lib/modules';
import { can, projectScopeFor } from '@/lib/page';

export interface SearchHit {
  group: string;
  id: string;
  title: string;
  subtitle?: string;
  href: string;
}

/** One query across everything this person may open. Each group returns at most `per` hits. */
export async function searchAll(auth: AuthContext, q: string, per = 6): Promise<SearchHit[]> {
  const { db, org } = auth;
  const t = org.terms;
  const term = q.trim();
  if (term.length < 2) return [];
  const on = new Set(modulesFor(auth.role, org).map((m) => m.key));
  const ci = { contains: term, mode: 'insensitive' as const };
  const digits = term.replace(/\D/g, '');

  const [leads, clients, projects, invoices, quotations, tasks] = await Promise.all([
    on.has('leads')
      ? db.lead.findMany({
          where: { ...leadScopeFor(auth), OR: [{ name: ci }, { email: ci }, { company: ci }, ...(digits.length >= 4 ? [{ phone: { contains: digits } }] : [])] },
          take: per,
          orderBy: { updatedAt: 'desc' },
          select: { id: true, name: true, company: true, phone: true, stage: { select: { name: true } } },
        })
      : [],
    on.has('clients')
      ? db.client.findMany({ where: { OR: [{ companyName: ci }, { contactName: ci }, { email: ci }, ...(digits.length >= 4 ? [{ phone: { contains: digits } }] : [])] }, take: per, select: { id: true, companyName: true, contactName: true } })
      : [],
    on.has('projects') ? db.project.findMany({ where: { ...projectScopeFor(auth), title: ci }, take: per, select: { id: true, title: true, status: true, client: { select: { companyName: true } } } }) : [],
    on.has('finance') && can(auth, 'finance.view')
      ? db.invoice.findMany({ where: { OR: [{ number: ci }, { billToName: ci }] }, take: per, orderBy: { issueDate: 'desc' }, select: { id: true, number: true, billToName: true, status: true } })
      : [],
    on.has('finance') && can(auth, 'finance.view')
      ? db.quotation.findMany({ where: { OR: [{ number: ci }, { client: { companyName: ci } }, { lead: { name: ci } }] }, take: per, orderBy: { createdAt: 'desc' }, select: { id: true, number: true, status: true, client: { select: { companyName: true } }, lead: { select: { name: true } } } })
      : [],
    on.has('projects')
      ? db.task.findMany({
          where: { title: ci, ...(can(auth, 'projects.view.all') ? {} : { OR: [{ assignedToId: auth.user.id }, { project: { managerId: auth.user.id } }] }) },
          take: per,
          select: { id: true, title: true, status: true, projectId: true, project: { select: { title: true } } },
        })
      : [],
  ]);
  const human = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, ' ');
  return [
    ...leads.map((l) => ({ group: t.lead.many, id: l.id, title: l.name, subtitle: [l.company, l.stage.name].filter(Boolean).join(' · '), href: `/leads/${l.id}` })),
    ...clients.map((c) => ({ group: t.client.many, id: c.id, title: c.companyName, subtitle: c.contactName ?? undefined, href: `/clients/${c.id}` })),
    ...projects.map((p) => ({ group: t.project.many, id: p.id, title: p.title, subtitle: `${p.client.companyName} · ${human(p.status)}`, href: `/projects/${p.id}` })),
    ...tasks.map((x) => ({ group: 'Tasks', id: x.id, title: x.title, subtitle: `${x.project.title} · ${human(x.status)}`, href: `/projects/${x.projectId}` })),
    ...invoices.map((i) => ({ group: 'Invoices', id: i.id, title: i.number, subtitle: `${i.billToName} · ${human(i.status)}`, href: `/finance/invoices/${i.id}` })),
    ...quotations.map((x) => ({ group: 'Quotations', id: x.id, title: x.number, subtitle: `${x.client?.companyName ?? x.lead?.name ?? ''} · ${human(x.status)}`, href: `/finance/quotations/${x.id}` })),
  ];
}
