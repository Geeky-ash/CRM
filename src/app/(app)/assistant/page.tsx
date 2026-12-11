import { Bot, CheckCircle2, CircleAlert, MessageCircle } from 'lucide-react';
import Link from 'next/link';
import { ActionButton, QuickForm } from '@/components/forms';
import { PageHeader } from '@/components/PageHeader';
import { Badge, EmptyState, Section, Stat, StatusBadge, Table, Tabs, td, tdNum } from '@/components/ui';
import { AI_LABEL, aiProvider, type Turn } from '@/lib/assistant';
import { requireModule } from '@/lib/auth';
import { whatsappConfigured } from '@/lib/meta';
import { moduleMetadata } from '@/lib/module-page';
import { can, enumOptions, formatters } from '@/lib/page';
import { getSetting } from '@/lib/settings';
import { TRIGGERS, VARIABLES } from '@/lib/wa-automation';

export const generateMetadata = () => moduleMetadata('/assistant');

const TABS = [
  { key: 'setup', label: 'Setup' },
  { key: 'packages', label: 'Service catalogue' },
  { key: 'website', label: 'Website chats' },
  { key: 'automation', label: 'WhatsApp automation' },
  { key: 'broadcasts', label: 'Broadcasts' },
] as const;

export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ tab?: string; inquiry?: string }> }) {
  const auth = await requireModule('/assistant');
  const { db, org } = auth;
  const f = formatters(org);
  const sp = await searchParams;
  const manage = can(auth, 'assistant.manage');
  const tab = TABS.some((t) => t.key === sp.tab) ? sp.tab! : 'setup';
  const appUrl = (process.env.APP_URL ?? '').replace(/\/$/, '');

  return (
    <>
      <PageHeader
        title="AI Assistant"
        description="Answers website visitors and WhatsApp messages from your service catalogue, and runs your WhatsApp automations."
        actions={
          can(auth, 'whatsapp.use') && (
            <Link className="btn-primary" href="/assistant/whatsapp">
              <MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp inbox
            </Link>
          )
        }
      />
      <Tabs active={tab} tabs={TABS.map((t) => ({ key: t.key, label: t.label, href: `/assistant?tab=${t.key}` }))} />
      {tab === 'setup' && <Setup />}
      {tab === 'packages' && <Packages />}
      {tab === 'website' && <Website />}
      {tab === 'automation' && <Automation />}
      {tab === 'broadcasts' && <Broadcasts />}
    </>
  );

  async function Setup() {
    const [web, autoReply, greeting, instructions, phoneId, packages, chats, waOut] = await Promise.all([
      getSetting(db, org.id, 'assistant.websiteChat'),
      getSetting(db, org.id, 'assistant.whatsappAutoReply'),
      getSetting(db, org.id, 'assistant.greeting'),
      getSetting(db, org.id, 'assistant.instructions'),
      getSetting(db, org.id, 'whatsapp.phoneNumberId'),
      db.servicePackage.count({ where: { active: true } }),
      db.chatInquiry.count(),
      db.whatsAppMessage.count({ where: { direction: 'OUT' } }),
    ]);
    const ai = aiProvider();
    const status = [
      { ok: Boolean(ai), label: 'AI replies', detail: ai ? `${AI_LABEL[ai]} answers from your catalogue.` : 'No AI key on the server (GEMINI_API_KEY or ANTHROPIC_API_KEY): simple catalogue-based replies are used.' },
      { ok: whatsappConfigured() && Boolean(phoneId), label: 'WhatsApp', detail: !whatsappConfigured() ? 'WHATSAPP_ACCESS_TOKEN is not set on the server.' : phoneId ? `Number id ${phoneId}` : 'Add your phone number id below.' },
      { ok: packages > 0, label: 'Service catalogue', detail: packages ? `${packages} active package${packages === 1 ? '' : 's'}` : 'Add at least one package so the assistant has something to offer.' },
    ];
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-3">
          {status.map((s) => (
            <div key={s.label} className="card flex gap-3 p-4">
              {s.ok ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden /> : <CircleAlert className="h-5 w-5 shrink-0 text-amber-500" aria-hidden />}
              <div>
                <p className="font-medium">{s.label}</p>
                <p className="text-sm text-slate-600">{s.detail}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <Section title="Behaviour">
            {manage ? (
              <QuickForm
                action="/api/assistant/settings"
                method="PATCH"
                columns={1}
                submitLabel="Save"
                fields={[
                  { name: 'assistant.websiteChat', label: 'Website chat is on', type: 'checkbox', defaultValue: Boolean(web) },
                  { name: 'assistant.whatsappAutoReply', label: 'Reply to WhatsApp messages automatically', type: 'checkbox', defaultValue: Boolean(autoReply), hint: 'A person replying, or a visitor asking for one, pauses it for that chat.' },
                  { name: 'assistant.greeting', label: 'Website greeting', required: true, defaultValue: String(greeting) },
                  { name: 'assistant.instructions', label: 'What the assistant should know', type: 'textarea', defaultValue: String(instructions), hint: 'Office hours, areas you serve, payment terms, what not to promise.' },
                  { name: 'whatsapp.phoneNumberId', label: 'WhatsApp phone number id', defaultValue: String(phoneId), hint: 'From Meta WhatsApp Manager → API setup. Incoming messages are routed to you by it.' },
                ]}
              />
            ) : (
              <p className="text-sm text-slate-600">Ask an admin to change these settings.</p>
            )}
          </Section>
          <div className="space-y-6">
            <Section title="Add chat to your website">
              <p className="mb-2 text-sm text-slate-600">Paste this before the closing body tag of your site. A chat bubble appears in the corner.</p>
              <code className="block rounded-md bg-slate-900 p-3 text-xs break-all text-slate-100">{`<script src="${appUrl || 'https://your-crm-domain'}/api/public/embed/${org.slug}" async></script>`}</code>
              <Link className="mt-3 inline-block text-sm font-medium text-brand-700 hover:underline" href={`/widget/${org.slug}`} target="_blank">
                Try the chat yourself →
              </Link>
            </Section>
            <Section title="WhatsApp webhook">
              <p className="text-sm text-slate-600">In your Meta app, subscribe WhatsApp messages to:</p>
              <code className="mt-2 block rounded-md bg-slate-100 p-2 text-xs break-all">{appUrl || '<your app URL>'}/api/webhooks/whatsapp</code>
            </Section>
            <div className="grid grid-cols-2 gap-4">
              <Stat label="Website conversations" value={chats} />
              <Stat label="WhatsApp messages sent" value={waOut} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  async function Packages() {
    const packages = await db.servicePackage.findMany({ orderBy: [{ active: 'desc' }, { name: 'asc' }] });
    return (
      <div className="space-y-6">
        {manage && (
          <QuickForm
            toggleLabel="New package"
            action="/api/assistant/packages"
            submitLabel="Add package"
            columns={2}
            fields={[
              { name: 'name', label: 'Name', required: true, placeholder: 'Business website' },
              { name: 'price', label: 'Starting price', type: 'money' },
              { name: 'description', label: 'What it is', type: 'textarea', required: true, wide: true },
              { name: 'features', label: 'What is included', type: 'textarea', hint: 'One per line.', wide: true },
              { name: 'billingNote', label: 'Billing note', placeholder: 'One-time, plus GST' },
              { name: 'deliveryTime', label: 'Delivery time', placeholder: '3–4 weeks' },
            ]}
          />
        )}
        {packages.length === 0 ? (
          <EmptyState title="No packages yet.">The assistant quotes only what is listed here, so it never invents prices.</EmptyState>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {packages.map((p) => (
              <article key={p.id} className={`card flex flex-col p-5 ${p.active ? '' : 'opacity-60'}`}>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold">{p.name}</h3>
                  {!p.active && <Badge>Hidden</Badge>}
                </div>
                {p.price && (
                  <p className="mt-1 text-lg font-semibold tabular-nums">
                    {f.money(p.price)} <span className="text-sm font-normal text-slate-500">{p.billingNote}</span>
                  </p>
                )}
                <p className="mt-2 text-sm text-slate-600">{p.description}</p>
                {p.features.length > 0 && (
                  <ul className="mt-3 space-y-1 text-sm">
                    {p.features.map((x) => (
                      <li key={x} className="flex gap-2">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                        {x}
                      </li>
                    ))}
                  </ul>
                )}
                {p.deliveryTime && <p className="mt-3 text-xs text-slate-500">Delivery: {p.deliveryTime}</p>}
                {manage && (
                  <div className="mt-auto flex gap-3 pt-4">
                    <ActionButton small variant="link" url={`/api/assistant/packages/${p.id}`} method="PATCH" body={{ active: !p.active }} label={p.active ? 'Hide' : 'Show'} />
                    <ActionButton small variant="link" url={`/api/assistant/packages/${p.id}`} method="DELETE" label="Delete" confirm={`Delete ${p.name}?`} />
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    );
  }

  async function Website() {
    const inquiries = await db.chatInquiry.findMany({ orderBy: { updatedAt: 'desc' }, take: 100, include: { lead: { select: { id: true, name: true } } } });
    const open = inquiries.find((i) => i.id === sp.inquiry) ?? inquiries[0];
    if (!inquiries.length) return <EmptyState title="No website conversations yet.">Add the chat to your website from Setup.</EmptyState>;
    return (
      <div className="card grid overflow-hidden md:grid-cols-[18rem_1fr]">
        <ul className="max-h-[36rem] divide-y divide-slate-100 overflow-y-auto border-b border-slate-200 md:border-r md:border-b-0">
          {inquiries.map((i) => {
            const t = i.transcript as unknown as Turn[];
            const first = t.find((x) => x.role === 'visitor')?.text ?? '';
            return (
              <li key={i.id}>
                <Link href={`/assistant?tab=website&inquiry=${i.id}`} className={`block px-4 py-3 text-sm ${i.id === open?.id ? 'bg-brand-50' : 'hover:bg-slate-50'}`}>
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{i.lead?.name ?? 'Anonymous visitor'}</span>
                    <span className="shrink-0 text-xs text-slate-500">{f.dateTime(i.updatedAt)}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-slate-500">{first}</span>
                  {i.needsHuman && <Badge tone="amber">Wants a person</Badge>}
                </Link>
              </li>
            );
          })}
        </ul>
        {open && (
          <div className="flex max-h-[36rem] flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3">
              <p className="text-sm text-slate-600">
                {open.visitorMessages} message{open.visitorMessages === 1 ? '' : 's'} from the visitor
              </p>
              {open.lead ? (
                <Link className="text-sm font-medium text-brand-700 hover:underline" href={`/leads/${open.lead.id}`}>
                  Open lead: {open.lead.name}
                </Link>
              ) : (
                <span className="text-sm text-slate-500">No contact details left yet</span>
              )}
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto bg-slate-50 p-5 text-sm">
              {(open.transcript as unknown as Turn[]).map((t, i) => (
                <div key={i} className={`flex ${t.role === 'visitor' ? 'justify-start' : 'justify-end'}`}>
                  <p className={`max-w-[75%] rounded-2xl px-3.5 py-2 whitespace-pre-wrap ${t.role === 'visitor' ? 'rounded-bl-md bg-white ring-1 ring-slate-200' : 'rounded-br-md bg-brand-600 text-white'}`}>
                    {t.role !== 'visitor' && <Bot className="mr-1 inline h-3.5 w-3.5 opacity-70" aria-label="Assistant" />}
                    {t.text}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  async function Automation() {
    const [templates, rules, stages, log] = await Promise.all([
      db.whatsAppTemplate.findMany({ orderBy: { name: 'asc' } }),
      db.whatsAppAutomation.findMany({ orderBy: { createdAt: 'asc' }, include: { template: { select: { name: true } } } }),
      db.pipelineStage.findMany({ orderBy: [{ pipelineId: 'asc' }, { sortOrder: 'asc' }], select: { id: true, name: true } }),
      db.whatsAppMessage.findMany({ where: { direction: 'OUT', templateId: { not: null } }, orderBy: { createdAt: 'desc' }, take: 25, include: { lead: { select: { name: true } }, client: { select: { companyName: true } }, automation: { select: { name: true } } } }),
    ]);
    const trig = (t: string) => TRIGGERS.find((x) => x.value === t)?.label ?? t;
    const stageName = (id: string | null) => stages.find((s) => s.id === id)?.name;
    return (
      <div className="space-y-6">
        {!whatsappConfigured() && (
          <p className="flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            WhatsApp is not connected on the server yet. Rules still run and every message is logged as not delivered, so you can set everything up now.
          </p>
        )}
        <Section title="Rules" actions={<span className="text-sm text-slate-500">Each rule sends once per record, never twice.</span>}>
          {rules.length === 0 ? (
            <p className="mb-4 text-sm text-slate-500">No rules yet. Popular ones: welcome new leads, remind before a follow-up, thank for a payment.</p>
          ) : (
            <Table head={['Rule', 'When', 'Sends', { label: 'Delay', right: true }, { label: 'Sent', right: true }, '']}>
              {rules.map((r) => (
                <tr key={r.id} className={r.active ? '' : 'opacity-60'}>
                  <td className={`${td} font-medium`}>{r.name}</td>
                  <td className={td}>
                    {trig(r.trigger)}
                    {r.stageId && <span className="text-slate-500"> → {stageName(r.stageId) ?? 'removed stage'}</span>}
                  </td>
                  <td className={`${td} font-mono text-xs`}>{r.template.name}</td>
                  <td className={tdNum}>{r.delayMinutes ? `${r.delayMinutes} min` : 'Now'}</td>
                  <td className={tdNum}>{r.sentCount}</td>
                  <td className={td}>
                    {manage && (
                      <span className="flex gap-3">
                        <ActionButton small variant="link" url={`/api/whatsapp/automations/${r.id}`} method="PATCH" body={{ active: !r.active }} label={r.active ? 'Pause' : 'Resume'} />
                        <ActionButton small variant="link" url={`/api/whatsapp/automations/${r.id}`} method="DELETE" label="Delete" confirm={`Delete rule ${r.name}?`} />
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          )}
          {manage && templates.some((t) => t.active) && (
            <div className="mt-4">
              <QuickForm
                toggleLabel="New rule"
                action="/api/whatsapp/automations"
                submitLabel="Add rule"
                columns={3}
                fields={[
                  { name: 'name', label: 'Name', required: true, placeholder: 'Welcome new leads' },
                  { name: 'trigger', label: 'When', type: 'select', required: true, options: TRIGGERS.map((t) => ({ value: t.value, label: t.label })), defaultValue: 'LEAD_CREATED' },
                  { name: 'templateId', label: 'Send template', type: 'select', required: true, options: templates.filter((t) => t.active).map((t) => ({ value: t.id, label: `${t.name} (${t.language})` })) },
                  { name: 'stageId', label: 'Stage (for "Lead moves to a stage")', type: 'select', options: stages.map((s) => ({ value: s.id, label: s.name })) },
                  { name: 'delayMinutes', label: 'Wait (minutes)', type: 'number', hint: 'For follow-ups: sent when the reminder fires.' },
                ]}
              />
            </div>
          )}
        </Section>

        <Section
          title="Templates"
          actions={manage && process.env.WHATSAPP_BUSINESS_ACCOUNT_ID ? <ActionButton small url="/api/whatsapp/templates/sync" label="Import approved templates" /> : undefined}
        >
          <p className="mb-4 text-sm text-slate-600">WhatsApp only lets businesses start a conversation with templates Meta has approved. Create them in WhatsApp Manager, then add them here with the same name and map each {'{{n}}'} placeholder.</p>
          {templates.length > 0 && (
            <ul className="mb-4 divide-y divide-slate-100">
              {templates.map((t) => (
                <li key={t.id} className={`py-3 text-sm ${t.active ? '' : 'opacity-60'}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold">
                      {t.name} <span className="font-sans font-normal text-slate-500">· {t.language} · {t.category.toLowerCase()}</span>
                    </span>
                    {manage && (
                      <span className="flex gap-3">
                        <ActionButton small variant="link" url={`/api/whatsapp/templates/${t.id}`} method="PATCH" body={{ active: !t.active }} label={t.active ? 'Switch off' : 'Switch on'} />
                        <ActionButton small variant="link" url={`/api/whatsapp/templates/${t.id}`} method="DELETE" label="Remove" confirm="Remove this template?" />
                      </span>
                    )}
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-slate-700">{t.body}</p>
                  {t.variables.length > 0 && <p className="mt-1 text-xs text-slate-500">{t.variables.map((v, i) => `{{${i + 1}}} = ${VARIABLES.find((x) => x.key === v)?.label ?? v}`).join(' · ')}</p>}
                </li>
              ))}
            </ul>
          )}
          {manage && (
            <QuickForm
              toggleLabel="Add a template"
              action="/api/whatsapp/templates"
              submitLabel="Add template"
              columns={3}
              fields={[
                { name: 'name', label: 'Template name', required: true, placeholder: 'payment_received' },
                { name: 'language', label: 'Language code', defaultValue: 'en' },
                { name: 'category', label: 'Category', type: 'select', options: enumOptions(['UTILITY', 'MARKETING']), defaultValue: 'UTILITY' },
                { name: 'body', label: 'Template text', type: 'textarea', required: true, wide: true, placeholder: 'Hi {{1}}, we received {{2}} against invoice {{3}}. Thank you!' },
                { name: 'variables', label: 'Fill placeholders with (in order, comma separated)', wide: true, placeholder: 'contact.firstName, payment.amount, invoice.number', hint: `Available: ${VARIABLES.map((v) => v.key).join(', ')}` },
              ]}
            />
          )}
        </Section>

        <Section title="Recently sent">
          {log.length === 0 ? (
            <p className="text-sm text-slate-500">Nothing sent yet.</p>
          ) : (
            <Table head={['When', 'To', 'Message', 'Via', 'Status']}>
              {log.map((m) => (
                <tr key={m.id}>
                  <td className={`${td} whitespace-nowrap text-slate-600`}>{f.dateTime(m.createdAt)}</td>
                  <td className={td}>{m.lead?.name ?? m.client?.companyName ?? m.toPhone}</td>
                  <td className={`${td} max-w-md truncate`} title={m.body}>
                    {m.body}
                  </td>
                  <td className={`${td} text-slate-600`}>{m.automation?.name ?? (m.broadcastId ? 'Broadcast' : 'By hand')}</td>
                  <td className={td}>
                    <span title={m.error ?? undefined}>
                      <StatusBadge status={m.status === 'failed' ? 'FAILED' : m.status.toUpperCase()} />
                    </span>
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </Section>
      </div>
    );
  }

  async function Broadcasts() {
    const [broadcasts, templates, stages] = await Promise.all([
      db.whatsAppBroadcast.findMany({ orderBy: { createdAt: 'desc' }, take: 50, include: { template: { select: { name: true } } } }),
      db.whatsAppTemplate.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
      db.pipelineStage.findMany({ orderBy: [{ pipelineId: 'asc' }, { sortOrder: 'asc' }], select: { id: true, name: true } }),
    ]);
    return (
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <Section title="Broadcasts">
          {broadcasts.length === 0 ? (
            <p className="text-sm text-slate-500">No broadcasts yet. Opted-out contacts (who replied STOP) are always skipped.</p>
          ) : (
            <Table head={['Broadcast', 'Template', { label: 'Sent', right: true }, { label: 'Failed', right: true }, 'Progress']}>
              {broadcasts.map((b) => {
                const pct = b.total ? Math.round(((b.sent + b.failed) / b.total) * 100) : 100;
                return (
                  <tr key={b.id}>
                    <td className={td}>
                      <span className="font-medium">{b.name}</span>
                      <span className="block text-xs text-slate-500">{f.dateTime(b.createdAt)} · {b.total} contacts</span>
                    </td>
                    <td className={`${td} font-mono text-xs`}>{b.template.name}</td>
                    <td className={tdNum}>{b.sent}</td>
                    <td className={`${tdNum} ${b.failed ? 'text-rose-700' : ''}`}>{b.failed}</td>
                    <td className={`${td} w-40`}>
                      <div className="h-1.5 rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${b.name} progress`}>
                        <div className="h-full rounded-full bg-brand-500" style={{ width: `${pct}%` }} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </Table>
          )}
        </Section>
        {manage && (
          <Section title="New broadcast">
            {templates.length === 0 ? (
              <p className="text-sm text-slate-500">Add an approved template first, under WhatsApp automation.</p>
            ) : (
              <QuickForm
                action="/api/whatsapp/broadcasts"
                submitLabel="Send broadcast"
                columns={1}
                savedText="Queued. Messages go out about one per second."
                fields={[
                  { name: 'name', label: 'Name', required: true, placeholder: 'Diwali offer' },
                  { name: 'templateId', label: 'Template', type: 'select', required: true, options: templates.map((t) => ({ value: t.id, label: t.name })) },
                  { name: 'stageId', label: 'Only leads in stage', type: 'select', options: stages.map((s) => ({ value: s.id, label: s.name })) },
                  { name: 'source', label: 'Only leads from', type: 'select', options: enumOptions(['MANUAL', 'META_ADS', 'INSTAGRAM', 'WHATSAPP', 'WEBSITE_CHAT', 'WEBSITE_FORM', 'REFERRAL', 'WALK_IN', 'PHONE_CALL', 'PORTAL']) },
                  { name: 'quality', label: 'Only quality', type: 'select', options: enumOptions(['HOT', 'WARM', 'COLD', 'UNRATED']) },
                ]}
              />
            )}
          </Section>
        )}
      </div>
    );
  }
}
