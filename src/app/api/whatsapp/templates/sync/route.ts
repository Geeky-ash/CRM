import { HttpError, ok, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { fetchApprovedTemplates } from '@/lib/meta';

/** POST — import approved templates from the WhatsApp Business Account (new ones only; map variables after). */
export const POST = route(async () => {
  const auth = await requireModuleApi('/assistant', 'assistant.manage');
  const waba = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;
  if (!waba) throw new HttpError(400, 'WHATSAPP_BUSINESS_ACCOUNT_ID is not set on the server. Add templates by hand instead.');
  let list;
  try {
    list = await fetchApprovedTemplates(waba);
  } catch (e) {
    throw new HttpError(502, e instanceof Error ? e.message : 'Could not reach WhatsApp.');
  }
  let added = 0;
  for (const t of list) {
    const exists = await auth.db.whatsAppTemplate.findFirst({ where: { name: t.name, language: t.language } });
    if (exists) continue;
    const slots = new Set([...t.body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]))).size;
    await auth.db.whatsAppTemplate.create({
      data: { organizationId: auth.org.id, name: t.name, language: t.language, category: t.category, body: t.body, variables: Array.from({ length: slots }, (_, i) => (i === 0 ? 'contact.name' : 'company.name')), active: slots <= 1 },
    });
    added++;
  }
  return ok({ added, total: list.length });
});
