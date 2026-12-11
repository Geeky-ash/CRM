import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionButton, LinkResultButton, QuickForm } from '@/components/forms';
import { PageHeader } from '@/components/PageHeader';
import { BackLink, Badge, DefinitionList, Section, Stat, StatusBadge, Table, td, tdNum } from '@/components/ui';
import { requireModule } from '@/lib/auth';
import { isModuleEnabled } from '@/lib/modules';
import { can, formatters, staffOptions } from '@/lib/page';
import { clientFields } from '../fields';

export const metadata = { title: 'Client' };

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const auth = await requireModule('/clients');
  const { db, org } = auth;
  const { id } = await params;
  const t = org.terms;
  const f = formatters(org);

  const client = await db.client.findFirst({
    where: { id },
    include: {
      portalUser: { select: { name: true, lastLoginAt: true } },
      projects: { orderBy: { createdAt: 'desc' }, select: { id: true, title: true, status: true, health: true, budget: true, targetDate: true } },
      invoices: { orderBy: { issueDate: 'desc' }, select: { id: true, number: true, issueDate: true, dueDate: true, total: true, amountPaid: true, status: true } },
      quotations: { orderBy: { issueDate: 'desc' }, select: { id: true, number: true, issueDate: true, total: true, status: true } },
      leads: { select: { id: true, name: true, createdAt: true } },
      requirementForms: { orderBy: { createdAt: 'desc' }, include: { project: { select: { title: true } } } },
    },
  });
  if (!client) notFound();

  const manage = can(auth, 'clients.manage');
  const staff = manage ? await staffOptions(db) : [];
  const manager = staff.find((s) => s.value === client.accountManagerId)?.label;
  const live = client.invoices.filter((i) => i.status !== 'DRAFT' && i.status !== 'CANCELLED');
  const billed = live.reduce((a, i) => a + Number(i.total), 0);
  const paid = live.reduce((a, i) => a + Number(i.amountPaid), 0);
  const showMoney = can(auth, 'money.view') || can(auth, 'finance.view');

  return (
    <>
      <BackLink href="/clients" label={t.client.many} />
      <PageHeader
        title={client.companyName}
        description={[client.contactName, client.phone, client.email].filter(Boolean).join(' · ')}
        actions={
          <div className="flex flex-wrap gap-2">
            {can(auth, 'projects.manage') && isModuleEnabled(org, 'projects') && (
              <Link className="btn-secondary" href={`/projects?new=1&clientId=${client.id}`}>
                New {t.project.one.toLowerCase()}
              </Link>
            )}
            {can(auth, 'finance.manage') && isModuleEnabled(org, 'finance') && (
              <>
                <Link className="btn-secondary" href={`/finance/quotations/new?clientId=${client.id}`}>
                  New quotation
                </Link>
                <Link className="btn-primary" href={`/finance/invoices/new?clientId=${client.id}`}>
                  New invoice
                </Link>
              </>
            )}
          </div>
        }
      />

      {showMoney && (
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <Stat label="Billed" value={f.money(billed)} hint={`${live.length} invoice${live.length === 1 ? '' : 's'}`} />
          <Stat label="Received" value={f.money(paid)} tone="green" />
          <Stat label="Outstanding" value={f.money(billed - paid)} tone={billed - paid > 0 ? 'red' : undefined} />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Section title={t.project.many}>
            {client.projects.length === 0 ? (
              <p className="text-sm text-slate-500">None yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {client.projects.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <Link className="font-medium hover:text-brand-700" href={`/projects/${p.id}`}>
                      {p.title}
                    </Link>
                    <span className="flex items-center gap-2">
                      {showMoney && <span className="tabular-nums text-slate-600">{f.money(p.budget)}</span>}
                      <StatusBadge status={p.status} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {isModuleEnabled(org, 'finance') && can(auth, 'finance.view') && (
            <Section title="Invoices">
              {client.invoices.length === 0 ? (
                <p className="text-sm text-slate-500">None yet.</p>
              ) : (
                <Table head={['Number', 'Issued', 'Due', { label: 'Total', right: true }, { label: 'Balance', right: true }, 'Status']}>
                  {client.invoices.map((i) => (
                    <tr key={i.id}>
                      <td className={td}>
                        <Link className="font-medium text-brand-700 hover:underline" href={`/finance/invoices/${i.id}`}>
                          {i.number}
                        </Link>
                      </td>
                      <td className={td}>{f.day(i.issueDate)}</td>
                      <td className={td}>{f.day(i.dueDate)}</td>
                      <td className={tdNum}>{f.money(i.total)}</td>
                      <td className={tdNum}>{f.money(Number(i.total) - Number(i.amountPaid))}</td>
                      <td className={td}>
                        <StatusBadge status={i.status} />
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
              {client.quotations.length > 0 && (
                <div className="mt-4 text-sm">
                  <p className="mb-2 font-medium text-slate-700">Quotations</p>
                  <ul className="space-y-1">
                    {client.quotations.map((q) => (
                      <li key={q.id} className="flex justify-between">
                        <Link className="text-brand-700 hover:underline" href={`/finance/quotations/${q.id}`}>
                          {q.number}
                        </Link>
                        <span className="flex items-center gap-2">
                          {f.money(q.total)} <StatusBadge status={q.status} />
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Section>
          )}

          <Section title="Requirements">
            {client.requirementForms.length === 0 && <p className="text-sm text-slate-500">No requirement forms yet.</p>}
            <ul className="space-y-4">
              {client.requirementForms.map((r) => (
                <li key={r.id} className="rounded-lg border border-slate-200 p-4 text-sm">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      Revision {r.revision}
                      {r.project && <span className="text-slate-500"> · {r.project.title}</span>}
                    </span>
                    <span className="flex items-center gap-2">
                      <StatusBadge status={r.status} />
                      {manage && r.status === 'PENDING' && (
                        <>
                          <ActionButton small url={`/api/requirements/${r.id}`} method="PATCH" body={{ status: 'APPROVED' }} label="Approve" />
                          <ActionButton small url={`/api/requirements/${r.id}`} method="PATCH" body={{ status: 'REJECTED' }} label="Reject" variant="danger" />
                        </>
                      )}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap text-slate-700">{r.scopeSummary}</p>
                  {r.deliverables && <p className="mt-2 whitespace-pre-wrap text-slate-600">Deliverables: {r.deliverables}</p>}
                  <p className="mt-2 text-xs text-slate-500">
                    {[r.techStack.join(', '), r.budget && f.money(r.budget), r.targetDate && `by ${f.day(r.targetDate)}`].filter(Boolean).join(' · ')}
                  </p>
                </li>
              ))}
            </ul>
            {manage && (
              <div className="mt-4 border-t border-slate-100 pt-4">
                <QuickForm
                  toggleLabel="Add requirements"
                  action={`/api/clients/${client.id}/requirements`}
                  submitLabel="Save requirements"
                  fields={[
                    { name: 'scopeSummary', label: 'Scope', type: 'textarea', required: true, wide: true },
                    { name: 'deliverables', label: 'Deliverables', type: 'textarea', wide: true },
                    { name: 'techStack', label: 'Tags or tech', placeholder: 'Comma separated' },
                    { name: 'budget', label: `Budget (${org.currency})`, type: 'money' },
                    { name: 'targetDate', label: 'Target date', type: 'date' },
                    { name: 'projectId', label: t.project.one, type: 'select', options: client.projects.map((p) => ({ value: p.id, label: p.title })) },
                  ]}
                />
              </div>
            )}
          </Section>
        </div>

        <div className="space-y-6">
          <Section title="Details">
            <DefinitionList
              items={[
                { label: 'GSTIN / tax no.', value: client.taxId },
                { label: 'State code', value: client.stateCode },
                { label: 'Industry', value: client.industry },
                { label: 'Account manager', value: manager },
                { label: 'Domain', value: client.domainName },
                { label: 'Renews', value: client.domainRenewalDate ? f.day(client.domainRenewalDate) : null },
              ]}
            />
            {client.billingAddress && <p className="mt-4 text-sm whitespace-pre-wrap text-slate-700">{client.billingAddress}</p>}
            {client.notes && <p className="mt-4 text-sm whitespace-pre-wrap text-slate-600">{client.notes}</p>}
            {client.leads.length > 0 && (
              <p className="mt-4 text-sm text-slate-600">
                From {t.lead.one.toLowerCase()}{' '}
                {client.leads.map((l) => (
                  <Link key={l.id} className="text-brand-700 hover:underline" href={`/leads/${l.id}`}>
                    {l.name}
                  </Link>
                ))}
              </p>
            )}
          </Section>

          {manage && (
            <Section title="Portal login">
              {client.portalUser ? (
                <p className="text-sm text-slate-600">
                  <Badge tone="green">Active</Badge> {client.portalUser.name}
                  {client.portalUser.lastLoginAt && <span className="block text-xs text-slate-500">Last sign-in {f.date(client.portalUser.lastLoginAt)}</span>}
                </p>
              ) : (
                <>
                  <p className="mb-3 text-sm text-slate-600">
                    Let {client.contactName} see {t.project.many.toLowerCase()}, invoices and requirements, and chat with your team. Client logins use no seat.
                  </p>
                  <LinkResultButton url={`/api/clients/${client.id}/portal`} label="Create portal invite" />
                </>
              )}
            </Section>
          )}

          {(manage || can(auth, 'finance.manage')) && (
            <Section title="Edit">
              <QuickForm action={`/api/clients/${client.id}`} method="PATCH" columns={1} submitLabel="Save" fields={clientFields(staff, client)} />
              {manage && client.projects.length === 0 && client.invoices.length === 0 && (
                <div className="mt-4 border-t border-slate-100 pt-4">
                  <ActionButton url={`/api/clients/${client.id}`} method="DELETE" label={`Delete ${t.client.one.toLowerCase()}`} variant="danger" confirm="Delete this record? This cannot be undone." redirectTo="/clients" />
                </div>
              )}
            </Section>
          )}
        </div>
      </div>
    </>
  );
}
