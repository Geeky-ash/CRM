import { z } from 'zod';
import { HttpError, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { logAudit } from '@/lib/page';
import { optionalText, requiredText } from '@/lib/validators';

const Schema = z.object({
  name: requiredText(120, 'Name'),
  adAccountId: z.string().trim().regex(/^(act_)?\d{5,20}$/, 'Looks like act_1234567890').transform((v) => v.replace(/^act_/, '')),
  pageId: optionalText(30).refine((v) => !v || /^\d+$/.test(v), 'Digits only'),
});

/** POST /api/marketing/accounts — connect a Meta ad account (and the page whose lead forms we receive). */
export const POST = route(async (request) => {
  const auth = await requireModuleApi('/marketing', 'marketing.manage');
  const input = await parseBody(request, Schema);
  if (await auth.db.metaAccount.findFirst({ where: { adAccountId: input.adAccountId } })) throw new HttpError(409, 'This ad account is already connected.', { adAccountId: ['Already connected'] });
  const account = await auth.db.$transaction(async (tx) => {
    const a = await tx.metaAccount.create({ data: { ...input, pageId: input.pageId ?? null, organizationId: auth.org.id, status: process.env.META_ACCESS_TOKEN ? 'CONNECTED' : 'NOT_CONFIGURED' } });
    await logAudit(tx, auth, request, { action: 'CREATE', entity: 'MetaAccount', entityId: a.id, summary: `Connected Meta account ${a.name}` });
    return a;
  });
  return ok(account, 201);
});
