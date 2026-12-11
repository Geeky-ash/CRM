import { notFound, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { PartySchema } from '../schema';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/finance', 'finance.manage');
  const { id } = await params;
  const input = await parseBody(request, PartySchema.partial());
  if (!(await auth.db.party.findFirst({ where: { id } }))) throw notFound('Party');
  return ok(await auth.db.party.update({ where: { id }, data: input }));
});
