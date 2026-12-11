import { z } from 'zod';
import { HttpError, notFound, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { VARIABLES } from '@/lib/wa-automation';

type Ctx = { params: Promise<{ id: string }> };
const keys = VARIABLES.map((v) => v.key);

/** PATCH { active?, variables? } — switch a template off, or map its placeholders. */
export const PATCH = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/assistant', 'assistant.manage');
  const { id } = await params;
  const input = await parseBody(request, z.object({ active: z.boolean().optional(), variables: z.preprocess((v) => (typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : v), z.array(z.string()).max(20).optional()) }));
  const t = await auth.db.whatsAppTemplate.findFirst({ where: { id } });
  if (!t) throw notFound('Template');
  if (input.variables) {
    const slots = new Set([...t.body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]))).size;
    if (input.variables.some((k) => !keys.includes(k))) throw new HttpError(400, 'Unknown variable.', { variables: ['Use the listed keys'] });
    if (input.variables.length !== slots) throw new HttpError(400, `This template needs ${slots} variables.`, { variables: [`Give ${slots}, in order`] });
  }
  return ok(await auth.db.whatsAppTemplate.update({ where: { id }, data: input }));
});

export const DELETE = route<Ctx>(async (_request, { params }) => {
  const auth = await requireModuleApi('/assistant', 'assistant.manage');
  const { id } = await params;
  const t = await auth.db.whatsAppTemplate.findFirst({ where: { id }, include: { _count: { select: { automations: true, broadcasts: true } } } });
  if (!t) throw notFound('Template');
  if (t._count.automations || t._count.broadcasts) throw new HttpError(409, 'Used by an automation or broadcast. Switch it off instead.');
  await auth.db.whatsAppTemplate.delete({ where: { id } });
  return ok({ id });
});
