import { Hash, Lock, MessageSquare, Users } from 'lucide-react';
import Link from 'next/link';
import { ChatRoom } from '@/components/ChatRoom';
import { QuickForm } from '@/components/forms';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState } from '@/components/ui';
import { requireModule } from '@/lib/auth';
import { moduleMetadata } from '@/lib/module-page';
import { staffOptions } from '@/lib/page';

export const generateMetadata = () => moduleMetadata('/chat');

const KIND_LABEL = { TEAM: 'Groups', PROJECT_INTERNAL: 'Project rooms (team only)', PROJECT_CLIENT: 'Client rooms', DIRECT: 'Direct messages' } as const;

export default async function ChatPage({ searchParams }: { searchParams: Promise<{ channel?: string }> }) {
  const auth = await requireModule('/chat');
  const { db, org, user } = auth;
  const sp = await searchParams;
  const staff = auth.role !== 'CLIENT';

  const memberships = await db.channelMember.findMany({
    where: { userId: user.id },
    include: { channel: { include: { members: { select: { userId: true, user: { select: { name: true } } } }, messages: { orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true } } } } },
  });
  const unread = await Promise.all(memberships.map((m) => db.message.count({ where: { channelId: m.channelId, createdAt: { gt: m.lastReadAt }, senderId: { not: user.id } } })));
  const rooms = memberships
    .map((m, i) => ({
      id: m.channelId,
      kind: m.channel.kind,
      name: m.channel.kind === 'DIRECT' ? (m.channel.members.find((x) => x.userId !== user.id)?.user.name ?? 'Just you') : m.channel.name,
      members: m.channel.members,
      unread: unread[i],
      last: m.channel.messages[0]?.createdAt ?? m.channel.createdAt,
    }))
    .sort((a, b) => b.last.getTime() - a.last.getTime());
  const active = rooms.find((r) => r.id === sp.channel) ?? rooms[0];
  const initial = active
    ? (await db.message.findMany({ where: { channelId: active.id }, orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, content: true, createdAt: true, senderId: true, deletedAt: true, sender: { select: { name: true } } } })).reverse()
    : [];
  if (active) await db.channelMember.updateMany({ where: { channelId: active.id, userId: user.id }, data: { lastReadAt: new Date() } });
  const people = staff ? (await staffOptions(db)).filter((p) => p.value !== user.id) : [];
  const icon = (k: string) => (k === 'DIRECT' ? MessageSquare : k === 'PROJECT_CLIENT' ? Users : k === 'PROJECT_INTERNAL' ? Lock : Hash);

  return (
    <>
      <PageHeader title="Chat" description={staff ? 'Groups, direct messages and project rooms. Client rooms are the only ones clients can see.' : 'Talk to the team working on your projects.'} />
      <div className="card grid h-[calc(100dvh-13rem)] min-h-[28rem] overflow-hidden md:grid-cols-[16rem_1fr]">
        <aside className="flex min-h-0 flex-col border-b border-slate-200 md:border-r md:border-b-0">
          <nav aria-label="Rooms" className="flex-1 space-y-4 overflow-y-auto p-3">
            {rooms.length === 0 && <p className="p-2 text-sm text-slate-500">No rooms yet.</p>}
            {(['TEAM', 'DIRECT', 'PROJECT_INTERNAL', 'PROJECT_CLIENT'] as const).map((k) => {
              const list = rooms.filter((r) => r.kind === k);
              if (!list.length) return null;
              return (
                <div key={k}>
                  <p className="mb-1 px-2 text-xs font-medium tracking-wide text-slate-500 uppercase">{KIND_LABEL[k]}</p>
                  <ul className="space-y-0.5">
                    {list.map((r) => {
                      const Icon = icon(r.kind);
                      return (
                        <li key={r.id}>
                          <Link href={`/chat?channel=${r.id}`} aria-current={r.id === active?.id ? 'page' : undefined} className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-sm ${r.id === active?.id ? 'bg-brand-50 font-medium text-brand-700' : 'text-slate-700 hover:bg-slate-100'}`}>
                            <Icon className="h-4 w-4 shrink-0 opacity-60" aria-hidden />
                            <span className="truncate">{r.name}</span>
                            {r.unread > 0 && r.id !== active?.id && <span className="ml-auto rounded-full bg-brand-600 px-1.5 text-xs font-semibold text-white tabular-nums">{r.unread}</span>}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </nav>
          {staff && (
            <div className="space-y-2 border-t border-slate-200 p-3">
              <QuickForm toggleLabel="New group" action="/api/chat/channels" submitLabel="Create" columns={1} redirectTo="/chat?channel=:id" fields={[{ name: 'name', label: 'Group name', required: true }]} />
              {people.length > 0 && (
                <QuickForm toggleLabel="Message someone" action="/api/chat/channels" submitLabel="Open chat" columns={1} redirectTo="/chat?channel=:id" fields={[{ name: 'directUserId', label: 'Colleague', type: 'select', required: true, options: people }]} />
              )}
            </div>
          )}
        </aside>
        <section className="flex min-h-0 flex-col" aria-label={active ? `Room ${active.name}` : 'Room'}>
          {active ? (
            <>
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3">
                <div>
                  <h2 className="font-semibold">{active.name}</h2>
                  <p className="text-xs text-slate-500">{active.members.map((m) => (m.userId === user.id ? 'You' : m.user.name)).join(', ')}</p>
                </div>
                {staff && active.kind !== 'DIRECT' && (
                  <QuickForm
                    toggleLabel="Add people"
                    action={`/api/chat/channels/${active.id}/members`}
                    submitLabel="Add"
                    columns={1}
                    fields={[{ name: 'userId', label: 'Colleague', type: 'select', required: true, options: people.filter((p) => !active.members.some((m) => m.userId === p.value)) }]}
                  />
                )}
              </header>
              <ChatRoom channelId={active.id} meId={user.id} initial={initial.map((m) => ({ id: m.id, senderId: m.senderId, sender: m.sender, createdAt: m.createdAt.toISOString(), content: m.deletedAt ? 'Message deleted' : m.content }))} timeZone={org.timezone} />
            </>
          ) : (
            <EmptyState title="Start a conversation">{staff ? 'Create a group or message a colleague.' : 'Your project rooms appear here.'}</EmptyState>
          )}
        </section>
      </div>
    </>
  );
}
