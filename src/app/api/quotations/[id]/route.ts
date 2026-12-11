import { z } from 'zod';
import { HttpError, notFound, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { logAudit } from '@/lib/page';

type Ctx = { params: Promise<{ id: string }> };

const NEXT: Record<string, string[]> = { DRAFT: ['SENT', 'ACCEPTED', 'DECLINED'], SENT: ['ACCEPTED', 'DECLINED', 'EXPIRED'], ACCEPTED: ['DECLINED'], DECLINED: ['SENT'], EXPIRED: ['SENT'] };

export const PATCH = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/finance', 'finance.manage');
  const { id } = await params;
  const { status } = await parseBody(request, z.object({ status: z.enum(['SENT', 'ACCEPTED', 'DECLINED', 'EXPIRED']) }));
  const q = await auth.db.quotation.findFirst({ where: { id } });
  if (!q) throw notFound('Quotation');
  if (!NEXT[q.status]?.includes(status)) throw new HttpError(409, `A ${q.status.toLowerCase()} quotation cannot become ${status.toLowerCase()}.`);
  const u = await auth.db.$transaction(async (tx) => {
    const r = await tx.quotation.update({ where: { id }, data: { status } });
    await logAudit(tx, auth, request, { action: 'UPDATE', entity: 'Quotation', entityId: id, summary: `${q.number}: ${status}` });
    return r;
  });
  return ok(u);
});
