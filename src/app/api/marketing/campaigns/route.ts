import { ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { logAudit } from '@/lib/page';
import { CampaignSchema } from './schema';

/** POST /api/marketing/campaigns — track a campaign by hand (for ads outside Meta, or before sync is set up). */
export const POST = route(async (request) => {
  const auth = await requireModuleApi('/marketing', 'marketing.manage');
  const input = await parseBody(request, CampaignSchema);
  const c = await auth.db.$transaction(async (tx) => {
    const created = await tx.adCampaign.create({ data: { ...input, metaAccountId: input.metaAccountId ?? null, spend: input.spend ?? '0', dailyBudget: input.dailyBudget ?? '0', organizationId: auth.org.id } });
    await logAudit(tx, auth, request, { action: 'CREATE', entity: 'AdCampaign', entityId: created.id, summary: `Campaign ${created.name}` });
    return created;
  });
  return ok(c, 201);
});
