import type { LeadQuality, LeadSource } from '@prisma/client';

export interface ScoreInput {
  quality: LeadQuality;
  source: LeadSource;
  phone: string | null;
  email: string | null;
  company: string | null;
  dealValue: { toString(): string };
  updatedAt: Date;
  lastInboundAt?: Date | null;
  stage: { kind: string; probability?: number };
}

/**
 * A transparent 0–100 lead score, so reps know whom to call first. Every point has a reason a
 * person can read: fit (quality, value, details), intent (inbound source, recent replies) and
 * momentum (stage, freshness). Closed leads have no score.
 */
export function leadScore(l: ScoreInput, now = Date.now()): { score: number; reasons: string[] } | null {
  if (l.stage.kind !== 'OPEN') return null;
  const reasons: string[] = [];
  let s = 20;
  const add = (n: number, why: string) => {
    s += n;
    reasons.push(`${n > 0 ? '+' : ''}${n} ${why}`);
  };
  if (l.quality === 'HOT') add(25, 'rated hot');
  else if (l.quality === 'WARM') add(12, 'rated warm');
  else if (l.quality === 'COLD') add(-5, 'rated cold');
  else if (l.quality === 'JUNK') add(-40, 'marked junk');
  if (l.phone) add(8, 'has phone');
  if (l.email) add(5, 'has email');
  if (l.company) add(4, 'company known');
  if (Number(l.dealValue.toString()) > 0) add(8, 'deal value set');
  if (l.source === 'REFERRAL') add(12, 'referral');
  else if (['WEBSITE_FORM', 'WEBSITE_CHAT', 'WHATSAPP', 'WALK_IN', 'PHONE_CALL'].includes(l.source)) add(8, 'reached out themselves');
  const days = (d: Date) => (now - d.getTime()) / 86_400_000;
  if (l.lastInboundAt && days(l.lastInboundAt) <= 3) add(12, 'messaged in the last 3 days');
  else if (l.lastInboundAt && days(l.lastInboundAt) <= 14) add(5, 'messaged in the last 2 weeks');
  if (l.stage.probability) add(Math.round(l.stage.probability / 5), `stage (${l.stage.probability}% likely)`);
  const idle = days(l.updatedAt);
  if (idle > 30) add(-12, 'untouched for a month');
  else if (idle > 14) add(-5, 'untouched for 2 weeks');
  return { score: Math.max(0, Math.min(100, s)), reasons };
}

export const scoreTone = (n: number) => (n >= 70 ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : n >= 45 ? 'bg-amber-50 text-amber-800 ring-amber-200' : 'bg-slate-100 text-slate-600 ring-slate-200');
