import { db } from '@/lib/db';
import { validMetaSignature, verifyWebhook } from '@/lib/meta';
import { handleInbound, orgForPhoneNumberId } from '@/lib/whatsapp-inbox';

export const dynamic = 'force-dynamic';

interface WaPayload {
  entry?: {
    changes?: {
      field?: string;
      value?: {
        metadata?: { phone_number_id?: string };
        contacts?: { wa_id: string; profile?: { name?: string } }[];
        messages?: { id: string; from: string; type: string; text?: { body: string }; button?: { text: string }; interactive?: { button_reply?: { title: string }; list_reply?: { title: string } } }[];
        statuses?: { id: string; status: string }[];
      };
    }[];
  }[];
}

/** Meta's subscription handshake. */
export const GET = (request: Request) => verifyWebhook(request);

/** Incoming WhatsApp messages and delivery statuses, routed to the company owning the number. */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!validMetaSignature(raw, request.headers.get('x-hub-signature-256'))) return new Response('Bad signature', { status: 401 });
  let payload: WaPayload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response('Bad JSON', { status: 400 });
  }
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value;
      const phoneNumberId = v?.metadata?.phone_number_id;
      if (!v || !phoneNumberId) continue;
      for (const s of v.statuses ?? []) await db.whatsAppMessage.updateMany({ where: { waMessageId: s.id }, data: { status: s.status } });
      const orgId = v.messages?.length ? await orgForPhoneNumberId(phoneNumberId) : null;
      if (!orgId) continue;
      for (const m of v.messages ?? []) {
        const text = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? `[${m.type} message]`;
        const name = v.contacts?.find((c) => c.wa_id === m.from)?.profile?.name;
        try {
          await handleInbound(orgId, { from: m.from, name, text, id: m.id, phoneNumberId });
        } catch (e) {
          console.error('[whatsapp] inbound failed', e);
        }
      }
    }
  }
  return new Response('OK'); // always 200 so Meta does not retry what we already stored
}
