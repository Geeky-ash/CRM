import { notFound, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { CampaignSchema } from '../schema';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (request, { params }) => {
  const auth = await requireModuleApi('/marketing', 'marketing.manage');
  const { id } = await params;
  const input = await parseBody(request, CampaignSchema.partial());
  if (!(await auth.db.adCampaign.findFirst({ where: { id } }))) throw notFound('Campaign');
  return ok(await auth.db.adCampaign.update({ where: { id }, data: input }));
});
