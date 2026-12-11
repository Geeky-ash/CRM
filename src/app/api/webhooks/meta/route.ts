import { db } from '@/lib/db';
import { intakeLead } from '@/lib/leads/intake';
import { fetchLeadgen, validMetaSignature, verifyWebhook } from '@/lib/meta';

export const dynamic = 'force-dynamic';

interface LeadgenPayload {
  object?: string;
  entry?: { changes?: { field?: string; value?: { leadgen_id?: string; page_id?: string; form_id?: string; ad_id?: string; campaign_id?: string } }[] }[];
}

/** Meta's subscription handshake. */
export const GET = (request: Request) => verifyWebhook(request);

/**
 * Facebook/Instagram Lead Ads. Each submission is routed to the company that connected the page,
 * fetched from the Graph API for its fields, and added as a lead (once per leadgen id).
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!validMetaSignature(raw, request.headers.get('x-hub-signature-256'))) return new Response('Bad signature', { status: 401 });
  let payload: LeadgenPayload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response('Bad JSON', { status: 400 });
  }
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value;
      if (change.field !== 'leadgen' || !v?.leadgen_id || !v.page_id) continue;
      const accounts = await db.metaAccount.findMany({ where: { pageId: v.page_id }, include: { organization: { select: { status: true } } } });
      for (const account of accounts.filter((a) => a.organization.status === 'ACTIVE')) {
        try {
          const details = await fetchLeadgen(v.leadgen_id).catch(() => null);
          const campaignExternalId = details?.campaignExternalId ?? v.campaign_id;
          const campaign = campaignExternalId ? await db.adCampaign.findFirst({ where: { organizationId: account.organizationId, externalId: campaignExternalId }, select: { id: true } }) : null;
          await intakeLead(db, account.organizationId, {
            name: details?.name || `Meta lead ${v.leadgen_id.slice(-6)}`,
            email: details?.email,
            phone: details?.phone,
            requirements: details?.requirements,
            source: 'META_ADS',
            externalId: `meta:${v.leadgen_id}`,
            campaignId: campaign?.id,
            note: details ? `From a ${account.name} lead form.` : `From a ${account.name} lead form. Details could not be fetched; check META_ACCESS_TOKEN.`,
          });
        } catch (e) {
          await db.metaAccount.update({ where: { id: account.id }, data: { lastSyncError: `Lead ${v.leadgen_id}: ${e instanceof Error ? e.message : 'failed'}`.slice(0, 500) } });
        }
      }
    }
  }
  return new Response('OK');
}
