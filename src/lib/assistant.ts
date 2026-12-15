/**
 * The sales assistant behind the website chat and WhatsApp auto-replies. It answers from the
 * company's service catalogue with Claude (ANTHROPIC_API_KEY) or Gemini (GEMINI_API_KEY); with
 * neither key, or if the call fails, it falls back to simple catalogue-based rules.
 * AI_PROVIDER=claude|gemini picks one when both keys are set (Claude otherwise).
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
// An alias Google keeps pointed at its current Flash model, so the default never retires.
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest';
// Tried when the main model is busy (429/5xx); a lighter model usually has capacity.
const GEMINI_FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || 'gemini-flash-lite-latest';
const BUSY_REPLY = 'Thanks for your message. A member of our team will get back to you shortly.';

export type AiProvider = 'claude' | 'gemini';

/** Which AI answers, from the keys on the server; null means rule-based replies only. */
export function aiProvider(): AiProvider | null {
  const claude = Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
  const gemini = Boolean(process.env.GEMINI_API_KEY);
  const wanted = process.env.AI_PROVIDER?.trim().toLowerCase();
  if (wanted === 'gemini' && gemini) return 'gemini';
  if (wanted === 'claude' && claude) return 'claude';
  return claude ? 'claude' : gemini ? 'gemini' : null;
}

export const aiConfigured = () => aiProvider() !== null;
export const AI_LABEL: Record<AiProvider, string> = { claude: 'Claude', gemini: 'Gemini' };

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

/** Contact details the CRM already holds for this person, such as the WhatsApp number a message came from. */
export interface KnownContact {
  name?: string;
  phone?: string;
  email?: string;
}

type Contact = ReturnType<typeof extractContact>;

export async function assistantReply(
  db: Db,
  org: AssistantOrg,
  history: Turn[],
  channel: 'website' | 'whatsapp',
  known: KnownContact = {}
): Promise<Reply> {
  const packages = await catalogue(db, org);
  const instructions = String(await getSetting(db, org.id, 'assistant.instructions'));
  const typed = extractContact(history);
  const contact: Contact = { name: known.name || typed.name, phone: known.phone || typed.phone, email: known.email || typed.email };
  const provider = aiProvider();
  if (provider) {
    try {
      const system = systemPrompt(org, packages, instructions, channel, contact);
      const turns = conversation(history);
      const raw = provider === 'gemini' ? await geminiReply(system, turns) : await claudeReply(system, turns);
      if (raw === null) return { text: BUSY_REPLY, needsHuman: true, source: 'ai' };
      return { text: raw.replace(HANDOFF, '').trim(), needsHuman: raw.includes(HANDOFF), source: 'ai' };
    } catch (e) {
      console.error(`[assistant] ${AI_LABEL[provider]} call failed, using rules:`, e instanceof Error ? e.message : e);
    }
  }
  return ruleReply(packages, history, contact, typed);
}

function systemPrompt(
  org: AssistantOrg,
  packages: Awaited<ReturnType<typeof catalogue>>,
  instructions: string,
  channel: 'website' | 'whatsapp',
  contact: Contact
): string {
  const onFile = [contact.name && `name: ${contact.name}`, contact.phone && `phone: ${contact.phone}`, contact.email && `email: ${contact.email}`].filter(Boolean).join(', ');
  return [
    `You are the sales assistant for ${org.name}, chatting with a prospective customer on ${channel === 'whatsapp' ? 'WhatsApp' : "the company's website"}.`,
    'Answer questions about the services, prices and timelines below. Use only these facts; if something is not covered, say a team member will confirm it.',
    'Describe each feature exactly as listed and never stretch it (for example, "hosting setup" does not mean hosting is free or included).',
    'Keep replies short and friendly: two to four sentences. Write plain text without markdown, headings or bullet symbols.',
    contact.phone || contact.email
      ? `The team already has this visitor's contact details (${onFile}). Never ask for their name, phone number or email; if they want a call or a follow-up, say the team will reach them on these details.`
      : contact.name
        ? `The visitor's name is ${contact.name}. When they show interest, ask for their phone number (or email) so the team can follow up.`
        : 'When the visitor shows interest, ask for their name and phone number (or email) so the team can follow up.',
    `If the visitor asks to talk to a person, wants a call, is upset, or asks something you cannot answer from these facts, tell them a team member will reach out soon and end your reply with ${HANDOFF}.`,
    'Never invent discounts, guarantees or deadlines.',
    '',
    `Services offered (JSON):\n${JSON.stringify(packages)}`,
    instructions ? `\nNotes from the company:\n${instructions}` : '',
  ].join('\n');
}

interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

/** The last 20 turns, merged so roles alternate, starting and ending with the visitor. */
function conversation(history: Turn[]): ChatTurn[] {
  const turns: ChatTurn[] = [];
  for (const t of history.slice(-20)) {
    const role = t.role === 'visitor' ? 'user' : 'assistant';
    const last = turns[turns.length - 1];
    if (last && last.role === role) last.text = `${last.text}\n${t.text}`;
    else turns.push({ role, text: t.text });
  }
  while (turns.length && turns[0].role !== 'user') turns.shift();
  if (!turns.length || turns[turns.length - 1].role !== 'user') throw new Error('No visitor message to answer');
  return turns;
}

/** Claude's reply text, or null when it declines to answer. */
async function claudeReply(system: string, turns: ChatTurn[]): Promise<string | null> {
  const response = await anthropic().beta.messages.create({
    model: MODEL,
    max_tokens: 2000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low' },
    system,
    messages: turns.map((t) => ({ role: t.role, content: t.text })),
  });
  if (response.stop_reason === 'refusal') return null;
  const text = response.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('')
    .trim();
  if (!text) throw new Error('Empty reply');
  return text;
}

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  error?: { message?: string };
}

class GeminiBusy extends Error {}

/**
 * Gemini's reply text (Google AI Studio API), or null when it blocks the request. When the main
 * model is busy or rate limited, the fallback model gets one try before giving up.
 */
async function geminiReply(system: string, turns: ChatTurn[]): Promise<string | null> {
  const models = [...new Set([GEMINI_MODEL, GEMINI_FALLBACK_MODEL].filter(Boolean))];
  let lastError: unknown;
  for (const model of models) {
    try {
      return await geminiCall(model, system, turns);
    } catch (e) {
      if (!(e instanceof GeminiBusy)) throw e;
      lastError = e;
      console.warn(`[assistant] ${e.message}; trying the next model`);
    }
  }
  throw lastError;
}

async function geminiCall(model: string, system: string, turns: ChatTurn[]): Promise<string | null> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    // The key goes in a header, never the URL, so it stays out of proxy and access logs.
    headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: turns.map((t) => ({ role: t.role === 'user' ? 'user' : 'model', parts: [{ text: t.text }] })),
      generationConfig: { maxOutputTokens: 4096 },
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const data = (await res.json().catch(() => ({}))) as GeminiResponse;
  if (res.status === 429 || res.status >= 500) throw new GeminiBusy(`Gemini ${model} ${res.status}: ${data.error?.message ?? res.statusText}`);
  if (!res.ok) throw new Error(`Gemini ${model} ${res.status}: ${data.error?.message ?? res.statusText}`);
  if (data.promptFeedback?.blockReason) return null;
  const candidate = data.candidates?.[0];
  if (candidate?.finishReason && ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII'].includes(candidate.finishReason)) return null;
  const text = (candidate?.content?.parts ?? [])
    .filter((p) => !p.thought && p.text)
    .map((p) => p.text)
    .join('')
    .trim();
  if (!text) throw new Error(`Empty reply from ${model} (${candidate?.finishReason ?? 'no candidate'})`);
  return text;
}

function ruleReply(packages: Awaited<ReturnType<typeof catalogue>>, history: Turn[], contact: Contact, typed: Contact): Reply {
  const last = [...history].reverse().find((t) => t.role === 'visitor')?.text.toLowerCase() ?? '';
  const ask = contact.phone || contact.email ? '' : ' Share your name and phone number and our team will get back to you.';
  if (/\b(human|person|agent|call me|talk to|speak to|manager|complaint)\b/.test(last)) {
    return { text: `Sure. A member of our team will reach out to you soon.${ask}`, needsHuman: true, source: 'rules' };
  }
  if ((typed.phone || typed.email) && /\d{6,}|@/.test(last)) {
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
