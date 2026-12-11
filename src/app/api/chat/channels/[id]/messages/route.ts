import { z } from 'zod';
import { forbidden, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi, type AuthContext } from '@/lib/auth';
import { notify } from '@/lib/notify';

type Ctx = { params: Promise<{ id: string }> };

async function membership(auth: AuthContext, channelId: string) {
  const m = await auth.db.channelMember.findFirst({ where: { channelId, userId: auth.user.id }, include: { channel: true } });
  if (!m) throw forbidden();
  return m;
}

const select = { id: true, content: true, createdAt: true, senderId: true, deletedAt: true, sender: { select: { name: true } } } as const;

/** GET ?after=ISO — new messages since the last poll (newest 50 without it); marks the room read. */
export const GET = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/chat', 'chat.use');
  const { id } = await params;
  await membership(auth, id);
  const after = new URL(request.url).searchParams.get('after');
  const since = after && !Number.isNaN(Date.parse(after)) ? new Date(after) : null;
  const rows = await auth.db.message.findMany({
    where: { channelId: id, ...(since ? { createdAt: { gt: since } } : {}) },
    orderBy: { createdAt: since ? 'asc' : 'desc' },
    take: since ? 200 : 50,
    select,
  });
  await auth.db.channelMember.updateMany({ where: { channelId: id, userId: auth.user.id }, data: { lastReadAt: new Date() } });
  return ok(since ? rows : rows.reverse());
});

/** POST { content } — send; people @mentioned by first name get a notification. */
export const POST = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/chat', 'chat.use');
  const { db, org, user } = auth;
  const { id } = await params;
  const m = await membership(auth, id);
  const { content } = await parseBody(request, z.object({ content: z.string().trim().min(1).max(4000) }));
  const members = await db.channelMember.findMany({ where: { channelId: id, userId: { not: user.id } }, select: { userId: true, user: { select: { name: true } } } });
  const lower = content.toLowerCase();
  const mentioned = members.filter((x) => lower.includes(`@${x.user.name.split(' ')[0].toLowerCase()}`)).map((x) => x.userId);
  const message = await db.message.create({ data: { organizationId: org.id, channelId: id, senderId: user.id, content, mentions: mentioned }, select });
  await db.channelMember.updateMany({ where: { channelId: id, userId: user.id }, data: { lastReadAt: new Date() } });
  const notifyIds = m.channel.kind === 'DIRECT' ? members.map((x) => x.userId) : mentioned;
  await notify(db, org.id, notifyIds, { title: m.channel.kind === 'DIRECT' ? `Message from ${user.name}` : `${user.name} mentioned you in ${m.channel.name}`, body: content.slice(0, 140), link: `/chat?channel=${id}` });
  return ok(message, 201);
});
