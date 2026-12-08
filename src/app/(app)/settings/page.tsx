import clsx from 'clsx';
import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { requireModule } from '@/lib/auth';
import { formatDate } from '@/lib/dates';
import { db as rootDb } from '@/lib/db';
import { localeFor } from '@/lib/format';
import { ALWAYS_ON, MODULE_KEYS } from '@/lib/module-keys';
import { MODULES } from '@/lib/modules';
import { hasPermission, ROLE_LABELS } from '@/lib/permissions';
import { PLANS, planIncludes } from '@/lib/plans';
import { INDUSTRY_TEMPLATES } from '@/lib/templates';
import { CompanyForm } from './CompanyForm';
import { FieldsPanel } from './FieldsPanel';
import { ModulesForm } from './ModulesForm';
import { PipelinePanel } from './PipelinePanel';
import { PlanPanel } from './PlanPanel';
import { TeamPanel } from './TeamPanel';

export const metadata = { title: 'Settings' };

const TABS = [
  { id: 'company', label: 'Company', perm: 'settings.manage' },
  { id: 'team', label: 'Team', perm: 'users.manage' },
  { id: 'pipeline', label: 'Pipeline', perm: 'settings.manage' },
  { id: 'fields', label: 'Custom fields', perm: 'settings.manage' },
  { id: 'modules', label: 'Modules', perm: 'settings.manage' },
  { id: 'plan', label: 'Plan', perm: 'settings.manage' },
] as const;

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string; welcome?: string }> }) {
  const auth = await requireModule('/settings');
  const { db, org } = auth;
  const params = await searchParams;
  const tabs = TABS.filter((t) => hasPermission(auth.role, t.perm));
  const tab = tabs.find((t) => t.id === params.tab)?.id ?? tabs[0]?.id;

  return (
    <>
      <PageHeader title="Settings" description={`${org.name} · ${INDUSTRY_TEMPLATES[org.industry].label}`} />

      {params.welcome && (
        <div className="card mb-6 border-brand-100 bg-brand-50 p-5 text-sm">
          <p className="font-medium text-brand-700">Your workspace is ready.</p>
          <p className="mt-1 text-slate-600">
            We set up a pipeline, fields and modules for {INDUSTRY_TEMPLATES[org.industry].label.toLowerCase()} businesses. Next: add your
            company details for invoices, then invite your team.
          </p>
        </div>
      )}

      <nav className="mb-6 flex gap-1 overflow-x-auto border-b border-slate-200">
        {tabs.map((t) => (
          <Link
            key={t.id}
            href={`/settings?tab=${t.id}`}
            className={clsx(
              '-mb-px whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium',
              tab === t.id ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800'
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === 'company' && <CompanyForm org={await rootDb.organization.findUniqueOrThrow({ where: { id: org.id } })} />}

      {tab === 'team' && (
        <TeamPanel
          currentUserId={auth.user.id}
          roles={Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label }))}
          members={(
            await db.membership.findMany({
              orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
              include: { user: { select: { name: true, email: true, lastLoginAt: true } } },
            })
          ).map((m) => ({
            id: m.id,
            userId: m.userId,
            name: m.user.name,
            email: m.user.email,
            role: m.role,
            designation: m.designation,
            status: m.status,
            lastSignIn: m.user.lastLoginAt ? formatDate(m.user.lastLoginAt, org.timezone, localeFor(org.country)) : null,
          }))}
          invitations={(
            await db.invitation.findMany({ where: { acceptedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' } })
          ).map((i) => ({ id: i.id, email: i.email, role: i.role, expires: formatDate(i.expiresAt, org.timezone, localeFor(org.country)) }))}
          seats={{ max: PLANS[org.plan].maxUsers }}
        />
      )}

      {tab === 'pipeline' && (
        <PipelinePanel
          pipelines={(
            await db.pipeline.findMany({
              orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
              include: { stages: { orderBy: { sortOrder: 'asc' }, include: { _count: { select: { leads: true } } } } },
            })
          ).map((p) => ({
            id: p.id,
            name: p.name,
            stages: p.stages.map((s) => ({ id: s.id, name: s.name, kind: s.kind, probability: s.probability, count: s._count.leads })),
          }))}
          leadTerm={org.terms.lead.many}
        />
      )}

      {tab === 'fields' && (
        <FieldsPanel
          terms={org.terms}
          fields={(await db.customFieldDef.findMany({ where: { archived: false }, orderBy: [{ entity: 'asc' }, { sortOrder: 'asc' }] })).map((f) => ({
            id: f.id,
            entity: f.entity,
            label: f.label,
            type: f.type,
            options: f.options,
            required: f.required,
            showInList: f.showInList,
          }))}
        />
      )}

      {tab === 'modules' && (
        <ModulesForm
          modules={MODULES.filter((m) => (MODULE_KEYS as readonly string[]).includes(m.key) && m.key !== 'portal').map((m) => ({
            key: m.key,
            label: m.label(org.terms),
            description: m.description(org.terms),
            locked: ALWAYS_ON.includes(m.key),
            inPlan: planIncludes(org.plan, m.key),
          }))}
          enabled={org.enabledModules}
        />
      )}

      {tab === 'plan' && (
        <PlanPanel
          current={org.plan}
          trialEndsAt={org.trialEndsAt?.toISOString() ?? null}
          plans={Object.entries(PLANS).map(([id, p]) => ({ id, label: p.label, price: p.pricePerUserMonthly, maxUsers: p.maxUsers, blurb: p.blurb }))}
        />
      )}
    </>
  );
}
