import { z } from 'zod';
import { notFound, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/assistant', 'assistant.manage');
  const { id } = await params;
  const { active } = await parseBody(request, z.object({ active: z.boolean() }));
  if (!(await auth.db.whatsAppAutomation.findFirst({ where: { id } }))) throw notFound('Automation');
  return ok(await auth.db.whatsAppAutomation.update({ where: { id }, data: { active } }));
});

export const DELETE = route<Ctx>(async (_request, { params }) => {
  const auth = await requireModuleApi('/assistant', 'assistant.manage');
  const { id } = await params;
  if (!(await auth.db.whatsAppAutomation.findFirst({ where: { id } }))) throw notFound('Automation');
  await auth.db.job.deleteMany({ where: { type: 'whatsapp.send', status: 'PENDING', dedupeKey: { startsWith: `wa:${id}:` } } });
  await auth.db.whatsAppAutomation.delete({ where: { id } });
  return ok({ id });
});
