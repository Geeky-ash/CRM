/**
 * Meta (Facebook/Instagram) Graph API: Lead Ads, campaign insights and WhatsApp Cloud API.
 * Configured from the environment; without a token the features stay off and say so.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Db } from '@/lib/db';

const GRAPH = 'https://graph.facebook.com/v21.0';

export const metaConfigured = () => Boolean(process.env.META_ACCESS_TOKEN);
export const whatsappConfigured = () => Boolean(process.env.WHATSAPP_ACCESS_TOKEN);

/** Checks the X-Hub-Signature-256 header Meta signs webhook bodies with. */
export function validMetaSignature(rawBody: string, header: string | null) {
  const secret = process.env.META_APP_SECRET;
  if (!secret) return process.env.NODE_ENV !== 'production'; // allowed only while developing
  if (!header?.startsWith('sha256=')) return false;
  const expected = Buffer.from(createHmac('sha256', secret).update(rawBody).digest('hex'));
  const given = Buffer.from(header.slice(7));
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** GET handshake Meta does when a webhook is registered. */
export function verifyWebhook(request: Request) {
  const url = new URL(request.url);
  const token = process.env.META_VERIFY_TOKEN;
  if (token && url.searchParams.get('hub.mode') === 'subscribe' && url.searchParams.get('hub.verify_token') === token) {
    return new Response(url.searchParams.get('hub.challenge') ?? '', { status: 200 });
  }
  return new Response('Forbidden', { status: 403 });
}

async function graph<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${GRAPH}/${path}${path.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(token)}`, { ...init, signal: AbortSignal.timeout(15_000) });
  const body = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok || body.error) throw new Error(body.error?.message ?? `Meta API returned ${res.status}`);
  return body;
}

/** Name, email, phone and campaign of a Lead Ads submission. */
export async function fetchLeadgen(leadgenId: string) {
  const token = process.env.META_ACCESS_TOKEN;
  if (!token) return null;
  const data = await graph<{ field_data?: { name: string; values: string[] }[]; campaign_id?: string; ad_name?: string }>(`${leadgenId}?fields=field_data,campaign_id,ad_name`, token);
  const field = (...names: string[]) => data.field_data?.find((f) => names.includes(f.name.toLowerCase()))?.values?.[0];
  const extra = (data.field_data ?? [])
    .filter((f) => !['full_name', 'first_name', 'last_name', 'email', 'phone_number', 'phone'].includes(f.name.toLowerCase()))
    .map((f) => `${f.name.replace(/_/g, ' ')}: ${f.values.join(', ')}`)
    .join('\n');
  return {
    name: field('full_name') ?? [field('first_name'), field('last_name')].filter(Boolean).join(' '),
    email: field('email'),
    phone: field('phone_number', 'phone'),
    campaignExternalId: data.campaign_id,
    requirements: extra || undefined,
  };
}

/** Pulls campaigns and lifetime spend/impressions/clicks for one ad account into AdCampaign. */
export async function syncAccount(db: Db, account: { id: string; organizationId: string; adAccountId: string }) {
  const token = process.env.META_ACCESS_TOKEN;
  if (!token) {
    await db.metaAccount.update({ where: { id: account.id }, data: { lastSyncError: 'META_ACCESS_TOKEN is not set on the server.', status: 'NOT_CONFIGURED' } });
    return 0;
  }
  try {
    const act = account.adAccountId.startsWith('act_') ? account.adAccountId : `act_${account.adAccountId}`;
    const res = await graph<{ data: { id: string; name: string; status: string; daily_budget?: string; insights?: { data: { spend?: string; impressions?: string; clicks?: string }[] } }[] }>(
      `${act}/campaigns?fields=id,name,status,daily_budget,insights.date_preset(maximum){spend,impressions,clicks}&limit=200`,
      token
    );
    for (const c of res.data) {
      const i = c.insights?.data?.[0];
      const data = {
        name: c.name,
        status: c.status,
        dailyBudget: c.daily_budget ? (Number(c.daily_budget) / 100).toFixed(2) : '0', // Meta returns minor units
        spend: i?.spend ?? '0',
        impressions: Number(i?.impressions ?? 0),
        clicks: Number(i?.clicks ?? 0),
        syncedAt: new Date(),
        metaAccountId: account.id,
      };
      await db.adCampaign.upsert({
        where: { organizationId_externalId: { organizationId: account.organizationId, externalId: c.id } },
        create: { ...data, organizationId: account.organizationId, externalId: c.id },
        update: data,
      });
    }
    await db.metaAccount.update({ where: { id: account.id }, data: { lastSyncedAt: new Date(), lastSyncError: null, status: 'CONNECTED' } });
    return res.data.length;
  } catch (e) {
    await db.metaAccount.update({ where: { id: account.id }, data: { lastSyncError: e instanceof Error ? e.message.slice(0, 500) : 'Sync failed', status: 'ERROR' } });
    return 0;
  }
}

/** Sends a WhatsApp text through the Cloud API. Free-form text works within 24h of the customer's last message. */
export async function sendWhatsApp(phoneNumberId: string, to: string, body: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!token) return { ok: false, error: 'WhatsApp is not connected (WHATSAPP_ACCESS_TOKEN is not set).' };
  if (!phoneNumberId) return { ok: false, error: 'No WhatsApp phone number id is set for this company.' };
  try {
    const res = await graph<{ messages?: { id: string }[] }>(`${phoneNumberId}/messages`, token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to: to.replace(/\D/g, ''), type: 'text', text: { body: body.slice(0, 4096) } }),
    });
    return { ok: true, id: res.messages?.[0]?.id ?? '' };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Send failed' };
  }
}

/** Sends an approved template (works any time, including outside the 24-hour window). */
export async function sendWhatsAppTemplate(
  phoneNumberId: string,
  to: string,
  template: { name: string; language: string },
  params: string[]
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!token) return { ok: false, error: 'WhatsApp is not connected (WHATSAPP_ACCESS_TOKEN is not set).' };
  if (!phoneNumberId) return { ok: false, error: 'No WhatsApp phone number id is set for this company.' };
  try {
    const res = await graph<{ messages?: { id: string }[] }>(`${phoneNumberId}/messages`, token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: to.replace(/\D/g, ''),
        type: 'template',
        template: {
          name: template.name,
          language: { code: template.language },
          ...(params.length ? { components: [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text: text || '-' })) }] } : {}),
        },
      }),
    });
    return { ok: true, id: res.messages?.[0]?.id ?? '' };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Send failed' };
  }
}

/** Approved templates of the WhatsApp Business Account (needs WHATSAPP_BUSINESS_ACCOUNT_ID). */
export async function fetchApprovedTemplates(wabaId: string) {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!token) throw new Error('WhatsApp is not connected (WHATSAPP_ACCESS_TOKEN is not set).');
  const res = await graph<{ data: { name: string; language: string; status: string; category: string; components: { type: string; text?: string }[] }[] }>(
    `${wabaId}/message_templates?fields=name,language,status,category,components&limit=200`,
    token
  );
  return res.data
    .filter((t) => t.status === 'APPROVED')
    .map((t) => ({ name: t.name, language: t.language, category: t.category, body: t.components.find((c) => c.type === 'BODY')?.text ?? '' }));
}
