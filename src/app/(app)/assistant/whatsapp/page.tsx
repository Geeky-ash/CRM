import { Bot, Clock, User } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AutoRefresh } from '@/components/AutoRefresh';
import { ActionButton, QuickForm } from '@/components/forms';
import { PageHeader } from '@/components/PageHeader';
import { Badge, BackLink, EmptyState } from '@/components/ui';
import { requireModule } from '@/lib/auth';
import { leadScopeFor } from '@/lib/leads/access';
import { whatsappConfigured } from '@/lib/meta';
import { can, formatters } from '@/lib/page';

export const metadata = { title: 'WhatsApp inbox' };

export default async function WhatsAppInbox({ searchParams }: { searchParams: Promise<{ lead?: string; q?: string }> }) {
  const auth = await requireModule('/assistant');
  if (!can(auth, 'whatsapp.use')) redirect('/assistant');
  const { db, org } = auth;
  const f = formatters(org);
  const sp = await searchParams;
  const scope = leadScopeFor(auth);

  const latest = await db.whatsAppMessage.groupBy({ by: ['leadId'], where: { leadId: { not: null }, lead: scope }, _max: { createdAt: true }, orderBy: { _max: { createdAt: 'desc' } }, take: 100 });
  const ids = latest.map((l) => l.leadId!);
  if (sp.lead && !ids.includes(sp.lead)) ids.unshift(sp.lead);
  const leads = await db.lead.findMany({
    where: { id: { in: ids }, ...scope, ...(sp.q ? { OR: [{ name: { contains: sp.q, mode: 'insensitive' } }, { phone: { contains: sp.q } }] } : {}) },
    select: { id: true, name: true, phone: true, waId: true, whatsappAiPaused: true, whatsappOptOut: true, lastInboundAt: true, waMessages: { orderBy: { createdAt: 'desc' }, take: 1, select: { body: true, direction: true } } },
  });
  const ordered = ids.map((id) => leads.find((l) => l.id === id)).filter((l): l is (typeof leads)[number] => Boolean(l));
  const active = ordered.find((l) => l.id === sp.lead) ?? ordered[0];
  const [messages, templates] = await Promise.all([
    active ? db.whatsAppMessage.findMany({ where: { leadId: active.id }, orderBy: { createdAt: 'asc' }, take: 300, include: { automation: { select: { name: true } } } }) : [],
    db.whatsAppTemplate.findMany({ where: { active: true }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
  ]);
  const senders = new Map((await db.membership.findMany({ select: { userId: true, user: { select: { name: true } } } })).map((m) => [m.userId, m.user.name]));
  const windowOpen = Boolean(active?.lastInboundAt && Date.now() - active.lastInboundAt.getTime() < 24 * 3600_000);
  const hoursLeft = active?.lastInboundAt ? Math.max(0, 24 - Math.floor((Date.now() - active.lastInboundAt.getTime()) / 3600_000)) : 0;

  return (
    <>
      <AutoRefresh seconds={8} />
      <BackLink href="/assistant" label="AI Assistant" />
      <PageHeader title="WhatsApp inbox" description={whatsappConfigured() ? 'Conversations with leads. The assistant replies until a person steps in.' : 'WhatsApp is not connected on the server yet; replies are saved but not delivered.'} />
      {ordered.length === 0 ? (
        <EmptyState title="No WhatsApp conversations yet.">They appear here when customers message your business number.</EmptyState>
      ) : (
        <div className="card grid h-[calc(100dvh-14rem)] min-h-[28rem] overflow-hidden md:grid-cols-[18rem_1fr]">
          <aside className="flex min-h-0 flex-col border-b border-slate-200 md:border-r md:border-b-0">
            <form className="border-b border-slate-200 p-3">
              <label htmlFor="q" className="sr-only">
                Search
              </label>
              <input id="q" name="q" defaultValue={sp.q} className="input" placeholder="Search name or number" />
            </form>
            <ul className="flex-1 divide-y divide-slate-100 overflow-y-auto">
              {ordered.map((l) => (
                <li key={l.id}>
                  <Link href={`/assistant/whatsapp?lead=${l.id}`} aria-current={l.id === active?.id ? 'page' : undefined} className={`block px-4 py-3 text-sm ${l.id === active?.id ? 'bg-brand-50' : 'hover:bg-slate-50'}`}>
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium">{l.name}</span>
                      {l.whatsappAiPaused ? <User className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-label="Handled by a person" /> : <Bot className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-label="Assistant replying" />}
                    </span>
                    <span className="mt-0.5 block truncate text-slate-500">
                      {l.waMessages[0]?.direction === 'OUT' && 'You: '}
                      {l.waMessages[0]?.body ?? 'No messages yet'}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </aside>
          {active && (
            <section className="flex min-h-0 flex-col" aria-label={`Conversation with ${active.name}`}>
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
                <div>
                  <Link href={`/leads/${active.id}`} className="font-semibold hover:text-brand-700">
                    {active.name}
                  </Link>
                  <p className="text-xs text-slate-500">
                    {active.waId ? `+${active.waId}` : active.phone}
                    {active.whatsappOptOut && ' · opted out'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {windowOpen ? (
                    <Badge tone="green">
                      <Clock className="mr-1 inline h-3 w-3" aria-hidden />
                      {hoursLeft}h to reply freely
                    </Badge>
                  ) : (
                    <Badge tone="amber">Template only</Badge>
                  )}
                  <ActionButton small url={`/api/whatsapp/${active.id}`} method="PATCH" body={{ aiPaused: !active.whatsappAiPaused }} label={active.whatsappAiPaused ? 'Let the assistant reply' : 'Take over from assistant'} />
                </div>
              </header>
              <div className="flex-1 space-y-2 overflow-y-auto bg-slate-50 px-5 py-4 text-sm">
                {messages.map((m) => (
                  <div key={m.id} className={`flex ${m.direction === 'IN' ? 'justify-start' : 'justify-end'}`}>
                    <div className="max-w-[75%]">
                      <p className={`rounded-2xl px-3.5 py-2 whitespace-pre-wrap ${m.direction === 'IN' ? 'rounded-bl-md bg-white ring-1 ring-slate-200' : m.status === 'failed' ? 'rounded-br-md bg-rose-50 text-rose-900 ring-1 ring-rose-200' : 'rounded-br-md bg-emerald-600 text-white'}`}>{m.body}</p>
                      <p className={`mt-0.5 text-[11px] text-slate-500 ${m.direction === 'IN' ? '' : 'text-right'}`}>
                        {f.dateTime(m.createdAt)}
                        {m.direction === 'OUT' && ` · ${m.sentById ? (senders.get(m.sentById) ?? 'Team') : m.automation ? m.automation.name : 'Assistant'} · ${m.status}`}
                        {m.error && ` · ${m.error}`}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="space-y-2 border-t border-slate-200 p-3">
                {windowOpen && !active.whatsappOptOut && (
                  <QuickForm action="/api/whatsapp" extra={{ leadId: active.id }} submitLabel="Send" columns={1} reset fields={[{ name: 'body', label: 'Reply', type: 'textarea', required: true, placeholder: 'Type a reply. Sending pauses the assistant for this chat.' }]} />
                )}
                {!active.whatsappOptOut && templates.length > 0 && (
                  <QuickForm
                    toggleLabel={windowOpen ? 'Send a template instead' : 'Send a template (24-hour window closed)'}
                    action="/api/whatsapp/send-template"
                    extra={{ leadId: active.id }}
                    submitLabel="Send template"
                    columns={1}
                    fields={[{ name: 'templateId', label: 'Template', type: 'select', required: true, options: templates.map((t) => ({ value: t.id, label: t.name })) }]}
                  />
                )}
                {!windowOpen && templates.length === 0 && <p className="text-sm text-slate-500">The 24-hour reply window is closed. Add an approved template under AI Assistant → WhatsApp automation to message them again.</p>}
              </div>
            </section>
          )}
        </div>
      )}
    </>
  );
}
