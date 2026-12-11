import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { ActionButton, QuickForm } from '@/components/forms';
import { PageHeader } from '@/components/PageHeader';
import { Badge, EmptyState, Section, Stat, Table, td, tdNum } from '@/components/ui';
import { requireModule } from '@/lib/auth';
import { dateOnly, localDateString } from '@/lib/dates';
import { metaConfigured } from '@/lib/meta';
import { moduleMetadata } from '@/lib/module-page';
import { can, formatters } from '@/lib/page';
import { zonedStart } from '@/lib/sales';

export const generateMetadata = () => moduleMetadata('/marketing');

export default async function MarketingPage() {
  const auth = await requireModule('/marketing');
  const { db, org } = auth;
  const f = formatters(org);
  const manage = can(auth, 'marketing.manage');
  const monthStart = zonedStart(dateOnly(`${localDateString(new Date(), org.timezone).slice(0, 7)}-01`), org.timezone);
  const appUrl = (process.env.APP_URL ?? '').replace(/\/$/, '');

  const [accounts, campaigns, leadsBy, wonBy, monthLeads, sources] = await Promise.all([
    db.metaAccount.findMany({ orderBy: { name: 'asc' } }),
    db.adCampaign.findMany({ orderBy: [{ status: 'asc' }, { name: 'asc' }], include: { metaAccount: { select: { name: true } } } }),
    db.lead.groupBy({ by: ['campaignId'], where: { campaignId: { not: null } }, _count: true }),
    db.lead.groupBy({ by: ['campaignId'], where: { campaignId: { not: null }, wonAt: { not: null } }, _count: true, _sum: { dealValue: true } }),
    db.lead.count({ where: { createdAt: { gte: monthStart }, source: { in: ['META_ADS', 'INSTAGRAM'] } } }),
    db.lead.groupBy({ by: ['source'], where: { createdAt: { gte: monthStart } }, _count: true }),
  ]);
  const spend = campaigns.reduce((a, c) => a + Number(c.spend), 0);
  const leads = leadsBy.reduce((a, l) => a + l._count, 0);
  const wonValue = wonBy.reduce((a, w) => a + Number(w._sum.dealValue ?? 0), 0);
  const configured = metaConfigured();

  return (
    <>
      <PageHeader
        title="Meta Ads"
        description="Ad accounts, campaign results and leads from Facebook and Instagram forms."
        actions={manage && accounts.length > 0 && <ActionButton url="/api/marketing/sync" label="Sync now" variant="secondary" />}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Total spend" value={f.money(spend)} hint="All tracked campaigns" />
        <Stat label="Leads from campaigns" value={leads} hint={leads ? `${f.money(spend / leads)} per lead` : undefined} />
        <Stat label="Ad leads this month" value={monthLeads} />
        <Stat label="Won from campaigns" value={f.money(wonValue)} hint={spend > 0 ? `Return ${(wonValue / spend).toFixed(1)}× spend` : undefined} tone={wonValue > spend && spend > 0 ? 'green' : undefined} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
        <Section title="Campaigns">
          {campaigns.length === 0 ? (
            <EmptyState title="No campaigns yet.">Connect an ad account and sync, or add a campaign by hand to track any ad channel.</EmptyState>
          ) : (
            <Table head={['Campaign', 'Status', { label: 'Spend', right: true }, { label: 'Clicks', right: true }, { label: 'CTR', right: true }, { label: 'Leads', right: true }, { label: 'Cost / lead', right: true }, { label: 'Won', right: true }]}>
              {campaigns.map((c) => {
                const l = leadsBy.find((x) => x.campaignId === c.id)?._count ?? 0;
                const w = wonBy.find((x) => x.campaignId === c.id);
                return (
                  <tr key={c.id}>
                    <td className={td}>
                      <span className="font-medium">{c.name}</span>
                      <span className="block text-xs text-slate-500">{c.metaAccount?.name ?? 'Tracked by hand'}{c.syncedAt && ` · synced ${f.dateTime(c.syncedAt)}`}</span>
                    </td>
                    <td className={td}>
                      <Badge tone={c.status === 'ACTIVE' ? 'green' : 'slate'}>{c.status.toLowerCase()}</Badge>
                    </td>
                    <td className={tdNum}>{f.money(c.spend)}</td>
                    <td className={tdNum}>{c.clicks.toLocaleString('en-IN')}</td>
                    <td className={tdNum}>{c.impressions ? `${((c.clicks / c.impressions) * 100).toFixed(2)}%` : '—'}</td>
                    <td className={tdNum}>{l}</td>
                    <td className={tdNum}>{l ? f.money(Number(c.spend) / l) : '—'}</td>
                    <td className={tdNum}>{w ? `${w._count} · ${f.money(w._sum.dealValue)}` : '—'}</td>
                  </tr>
                );
              })}
            </Table>
          )}
          {manage && (
            <div className="mt-4">
              <QuickForm
                toggleLabel="Track a campaign by hand"
                action="/api/marketing/campaigns"
                submitLabel="Add campaign"
                columns={3}
                fields={[
                  { name: 'name', label: 'Name', required: true },
                  { name: 'spend', label: 'Spend so far', type: 'money' },
                  { name: 'dailyBudget', label: 'Daily budget', type: 'money' },
                  { name: 'impressions', label: 'Impressions', type: 'number' },
                  { name: 'clicks', label: 'Clicks', type: 'number' },
                  { name: 'status', label: 'Status', type: 'select', options: [{ value: 'ACTIVE', label: 'Active' }, { value: 'PAUSED', label: 'Paused' }], defaultValue: 'ACTIVE' },
                ]}
              />
            </div>
          )}
        </Section>

        <div className="space-y-6">
          <Section title="Ad accounts">
            {!configured && (
              <p className="mb-4 flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>Automatic sync and lead-form details need META_ACCESS_TOKEN on the server. Ask your administrator; until then, track campaigns by hand.</span>
              </p>
            )}
            {accounts.length === 0 ? (
              <p className="text-sm text-slate-500">No ad account connected.</p>
            ) : (
              <ul className="mb-4 divide-y divide-slate-100 text-sm">
                {accounts.map((a) => (
                  <li key={a.id} className="py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{a.name}</span>
                      {a.lastSyncError ? <Badge tone="red">Error</Badge> : a.lastSyncedAt ? <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-label="Synced" /> : <Badge>Not synced</Badge>}
                    </div>
                    <p className="text-xs text-slate-500">
                      act_{a.adAccountId}
                      {a.pageId && ` · page ${a.pageId}`}
                      {a.lastSyncedAt && ` · ${f.dateTime(a.lastSyncedAt)}`}
                    </p>
                    {a.lastSyncError && <p className="mt-1 text-xs text-rose-700">{a.lastSyncError}</p>}
                    {manage && <ActionButton small variant="link" url={`/api/marketing/accounts/${a.id}`} method="DELETE" label="Disconnect" confirm={`Disconnect ${a.name}? Its campaigns stay in reports.`} />}
                  </li>
                ))}
              </ul>
            )}
            {manage && (
              <QuickForm
                toggleLabel="Connect an ad account"
                action="/api/marketing/accounts"
                submitLabel="Connect"
                columns={1}
                fields={[
                  { name: 'name', label: 'Name', required: true, placeholder: 'Main brand account' },
                  { name: 'adAccountId', label: 'Ad account id', required: true, placeholder: 'act_1234567890' },
                  { name: 'pageId', label: 'Facebook page id', hint: 'Lead forms from this page become leads automatically.' },
                ]}
              />
            )}
          </Section>
          <Section title="Lead forms webhook">
            <p className="text-sm text-slate-600">
              In your Meta app, subscribe the page to <span className="font-medium">leadgen</span> with this callback URL and the verify token your administrator set:
            </p>
            <code className="mt-2 block rounded-md bg-slate-100 p-2 text-xs break-all">{appUrl || '<your app URL>'}/api/webhooks/meta</code>
          </Section>
          <Section title="Your website's contact form">
            <p className="text-sm text-slate-600">Point any form on your site here. Fields: name, email, phone, company, message (and optional utm_campaign, redirect).</p>
            <code className="mt-2 block rounded-md bg-slate-900 p-3 text-xs break-all whitespace-pre-wrap text-slate-100">{`<form method="post" action="${appUrl || 'https://your-crm-domain'}/api/public/leads/${org.slug}">
  <input name="name" required>
  <input name="email" type="email">
  <input name="phone" type="tel">
  <textarea name="message"></textarea>
  <input name="website" style="display:none" tabindex="-1" autocomplete="off">
  <button>Send</button>
</form>`}</code>
            <p className="mt-2 text-xs text-slate-500">The hidden “website” field catches spam bots. Duplicates by phone or email are merged into the existing lead.</p>
          </Section>
          <Section title="Leads by source this month">
            {sources.length === 0 ? (
              <p className="text-sm text-slate-500">No leads yet this month.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {sources
                  .sort((a, b) => b._count - a._count)
                  .map((s) => {
                    const max = Math.max(...sources.map((x) => x._count));
                    return (
                      <li key={s.source}>
                        <div className="flex justify-between">
                          <span>{s.source.charAt(0) + s.source.slice(1).toLowerCase().replace(/_/g, ' ')}</span>
                          <span className="tabular-nums text-slate-600">{s._count}</span>
                        </div>
                        <div className="mt-1 h-1.5 rounded-full bg-slate-100">
                          <div className="h-full rounded-full bg-brand-500" style={{ width: `${(s._count / max) * 100}%` }} />
                        </div>
                      </li>
                    );
                  })}
              </ul>
            )}
          </Section>
        </div>
      </div>
    </>
  );
}
