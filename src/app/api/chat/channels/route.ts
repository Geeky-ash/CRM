import { z } from 'zod';
import { forbidden, HttpError, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';

const Schema = z.union([
  z.object({ name: z.string().trim().min(2, 'Give the group a name').max(60), memberIds: z.array(z.string().uuid()).max(200).default([]) }),
  z.object({ directUserId: z.string().uuid() }),
]);

/** POST /api/chat/channels — a team group, or a direct conversation with one colleague. */
export const POST = route(async (request) => {
  const auth = await requireModuleApi('/chat', 'chat.use');
  const { db, org, user } = auth;
  if (auth.role === 'CLIENT') throw forbidden();
  const input = await parseBody(request, Schema);
  const staff = new Set((await db.membership.findMany({ where: { status: 'ACTIVE', role: { not: 'CLIENT' } }, select: { userId: true } })).map((m) => m.userId));

  if ('directUserId' in input) {
    if (input.directUserId === user.id || !staff.has(input.directUserId)) throw new HttpError(400, 'Pick a colleague.');
    const existing = await db.chatChannel.findFirst({
      where: { kind: 'DIRECT', AND: [{ members: { some: { userId: user.id } } }, { members: { some: { userId: input.directUserId } } }] },
    });
    if (existing) return ok(existing);
    const channel = await db.chatChannel.create({
      data: { organizationId: org.id, kind: 'DIRECT', name: 'Direct', members: { create: [user.id, input.directUserId].map((userId) => ({ organizationId: org.id, userId })) } },
    });
    return ok(channel, 201);
  }
  const members = [...new Set([user.id, ...input.memberIds.filter((id) => staff.has(id))])];
  const channel = await db.chatChannel.create({
    data: { organizationId: org.id, kind: 'TEAM', name: input.name, members: { create: members.map((userId) => ({ organizationId: org.id, userId })) } },
  });
  return ok(channel, 201);
});
