import { z } from 'zod';
import { forbidden, HttpError, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';

type Ctx = { params: Promise<{ id: string }> };

/** POST { userId } — add a colleague to a group or project room you are in. Clients join only client rooms, via their portal. */
export const POST = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/chat', 'chat.use');
  const { db, org, user } = auth;
  const { id } = await params;
  const { userId } = await parseBody(request, z.object({ userId: z.string().uuid() }));
  const me = await db.channelMember.findFirst({ where: { channelId: id, userId: user.id }, include: { channel: true } });
  if (!me || auth.role === 'CLIENT') throw forbidden();
  if (me.channel.kind === 'DIRECT') throw new HttpError(400, 'Start a group to talk with more people.');
  const member = await db.membership.findFirst({ where: { userId, status: 'ACTIVE', role: { not: 'CLIENT' } } });
  if (!member) throw new HttpError(400, 'Not an active colleague.');
  await db.channelMember.upsert({ where: { channelId_userId: { channelId: id, userId } }, create: { organizationId: org.id, channelId: id, userId }, update: {} });
  return ok({ id, userId });
});
