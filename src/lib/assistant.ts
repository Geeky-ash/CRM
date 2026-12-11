/**
 * The sales assistant behind the website chat and WhatsApp auto-replies. With ANTHROPIC_API_KEY
 * (or an `ant auth login` profile) it answers with Claude from the company's service catalogue;
 * otherwise, or if the call fails, it falls back to simple catalogue-based rules.
 */
import Anthropic from '@anthropic-ai/sdk';
import type { Db } from '@/lib/db';
import { formatMoney } from '@/lib/format';
import { getSetting } from '@/lib/settings';

export interface Turn {
  role: 'visitor' | 'assistant' | 'agent';
  text: string;
  at: string;
}

export interface AssistantOrg {
  id: string;
  name: string;
  currency: string;
  country: string;
}

export interface Reply {
  text: string;
  needsHuman: boolean;
  source: 'ai' | 'rules';
}

const HANDOFF = '[[HUMAN]]';
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';

export const aiConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

let client: Anthropic | null = null;
const anthropic = () => (client ??= new Anthropic({ timeout: 30_000, maxRetries: 1 }));

/** Contact details a visitor typed into the conversation. */
export function extractContact(turns: Turn[]) {
  const text = turns
    .filter((t) => t.role === 'visitor')
    .map((t) => t.text)
    .join('\n');
  const email = text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/)?.[0];
  const phone = text.match(/(?:\+?\d[\d\s-]{8,14}\d)/)?.[0]?.replace(/[\s-]/g, '');
  const name = text.match(/(?:my name is|i am|i'm|this is)\s+([A-Za-z][A-Za-z.]*(?:\s+[A-Za-z][A-Za-z.]*){0,2})/i)?.[1];
  return { email, phone: phone && phone.replace(/\D/g, '').length >= 10 ? phone : undefined, name };
}

async function catalogue(db: Db, org: AssistantOrg) {
  const packages = await db.servicePackage.findMany({ where: { organizationId: org.id, active: true }, orderBy: { name: 'asc' } });
  return packages.map((p) => ({
    name: p.name,
    description: p.description,
    price: p.price ? formatMoney(p.price, org.currency, org.country) : null,
    billingNote: p.billingNote,
    deliveryTime: p.deliveryTime,
    features: p.features,
  }));
}

export async function assistantReply(db: Db, org: AssistantOrg, history: Turn[], channel: 'website' | 'whatsapp'): Promise<Reply> {
  const packages = await catalogue(db, org);
  const instructions = String(await getSetting(db, org.id, 'assistant.instructions'));
  const contact = extractContact(history);
  if (aiConfigured()) {
    try {
      return await claudeReply(org, packages, instructions, history, channel, contact);
    } catch (e) {
      console.error('[assistant] Claude call failed, using rules:', e instanceof Error ? e.message : e);
    }
  }
  return ruleReply(packages, history, contact);
}

async function claudeReply(
  org: AssistantOrg,
  packages: Awaited<ReturnType<typeof catalogue>>,
  instructions: string,
  history: Turn[],
  channel: 'website' | 'whatsapp',
  contact: ReturnType<typeof extractContact>
): Promise<Reply> {
  const system = [
    `You are the sales assistant for ${org.name}, chatting with a prospective customer on ${channel === 'whatsapp' ? 'WhatsApp' : "the company's website"}.`,
    'Answer questions about the services, prices and timelines below. Use only these facts; if something is not covered, say a team member will confirm it.',
    'Keep replies short and friendly: two to four sentences. Write plain text without markdown, headings or bullet symbols.',
    contact.phone || contact.email
      ? 'The visitor has already shared contact details; do not ask for them again.'
      : 'When the visitor shows interest, ask for their name and phone number (or email) so the team can follow up.',
    `If the visitor asks to talk to a person, wants a call, is upset, or asks something you cannot answer from these facts, tell them a team member will reach out soon and end your reply with ${HANDOFF}.`,
    'Never invent discounts, guarantees or deadlines.',
    '',
    `Services offered (JSON):\n${JSON.stringify(packages)}`,
    instructions ? `\nNotes from the company:\n${instructions}` : '',
  ].join('\n');

  const messages: Anthropic.Beta.BetaMessageParam[] = [];
  for (const t of history.slice(-20)) {
    const role = t.role === 'visitor' ? 'user' : 'assistant';
    const last = messages[messages.length - 1];
    if (last && last.role === role) last.content = `${last.content as string}\n${t.text}`;
    else messages.push({ role, content: t.text });
  }
  while (messages.length && messages[0].role !== 'user') messages.shift();
  if (!messages.length || messages[messages.length - 1].role !== 'user') throw new Error('No visitor message to answer');

  const response = await anthropic().beta.messages.create({
    model: MODEL,
    max_tokens: 2000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low' },
    system,
    messages,
  });
  if (response.stop_reason === 'refusal') return { text: 'Thanks for your message. A member of our team will get back to you shortly.', needsHuman: true, source: 'ai' };
  const text = response.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('')
    .trim();
  if (!text) throw new Error('Empty reply');
  return { text: text.replace(HANDOFF, '').trim(), needsHuman: text.includes(HANDOFF), source: 'ai' };
}

function ruleReply(packages: Awaited<ReturnType<typeof catalogue>>, history: Turn[], contact: ReturnType<typeof extractContact>): Reply {
  const last = [...history].reverse().find((t) => t.role === 'visitor')?.text.toLowerCase() ?? '';
  const ask = contact.phone || contact.email ? '' : ' Share your name and phone number and our team will get back to you.';
  if (/\b(human|person|agent|call me|talk to|speak to|manager|complaint)\b/.test(last)) {
    return { text: `Sure. A member of our team will reach out to you soon.${ask}`, needsHuman: true, source: 'rules' };
  }
  if ((contact.phone || contact.email) && /\d{6,}|@/.test(last)) {
    return { text: `Thank you${contact.name ? `, ${contact.name}` : ''}! Our team will contact you shortly. Anything else you would like to know meanwhile?`, needsHuman: false, source: 'rules' };
  }
  if (!packages.length) return { text: `Thanks for reaching out! Tell us what you are looking for and our team will help.${ask}`, needsHuman: !ask, source: 'rules' };

  const hit = packages.find((p) => last.includes(p.name.toLowerCase()) || p.features.some((f) => f.length > 3 && last.includes(f.toLowerCase())));
  if (hit) {
    const parts = [`${hit.name}: ${hit.description}`, hit.price && `Price: ${hit.price}${hit.billingNote ? ` (${hit.billingNote})` : ''}.`, hit.deliveryTime && `Delivery: ${hit.deliveryTime}.`];
    return { text: parts.filter(Boolean).join(' ') + ask, needsHuman: false, source: 'rules' };
  }
  if (/\b(price|cost|rate|charges?|fees?|budget|how much|quote|pricing)\b/.test(last)) {
    const list = packages.map((p) => `${p.name}${p.price ? ` from ${p.price}` : ''}`).join('; ');
    return { text: `Our packages: ${list}. Ask about any of them for details.${ask}`, needsHuman: false, source: 'rules' };
  }
  return { text: `We offer ${packages.map((p) => p.name).join(', ')}. Which one interests you?${ask}`, needsHuman: false, source: 'rules' };
}
