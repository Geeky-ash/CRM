import { WorkStatus } from '@prisma/client';
import { z } from 'zod';
import { ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';

/** POST /api/hr/status { status } — set "on lunch", "in a meeting"... (ends the previous status). */
export const POST = route(async (request) => {
  const auth = await requireModuleApi('/hr', 'hr.self');
  const { status } = await parseBody(request, z.object({ status: z.enum(WorkStatus) }));
  const now = new Date();
  await auth.db.$transaction(async (tx) => {
    await tx.breakLog.updateMany({ where: { userId: auth.user.id, endedAt: null }, data: { endedAt: now } });
    await tx.breakLog.create({ data: { organizationId: auth.org.id, userId: auth.user.id, status, startedAt: now } });
  });
  return ok({ status });
});
