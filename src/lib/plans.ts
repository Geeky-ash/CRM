/**
 * Subscription plans: what each includes and its limits. Prices are placeholders to set before
 * selling; they are shown in Settings → Plan and enforced only through `maxUsers` and `modules`.
 */
import type { Plan } from '@prisma/client';
import type { ModuleKey } from '@/lib/module-keys';

export interface PlanInfo {
  label: string;
  /** Per user per month, in INR. null = talk to sales. */
  pricePerUserMonthly: number | null;
  maxUsers: number;
  modules: readonly ModuleKey[] | 'all';
  blurb: string;
}

const CORE: ModuleKey[] = ['dashboard', 'leads', 'clients', 'finance', 'chat', 'sales', 'reports', 'settings', 'portal'];

export const TRIAL_DAYS = 14;

export const PLANS: Record<Plan, PlanInfo> = {
  TRIAL: { label: 'Free trial', pricePerUserMonthly: 0, maxUsers: 10, modules: 'all', blurb: `${TRIAL_DAYS} days, everything included` },
  STARTER: { label: 'Starter', pricePerUserMonthly: 499, maxUsers: 10, modules: CORE, blurb: 'Leads, customers, billing and team chat' },
  GROWTH: {
    label: 'Growth',
    pricePerUserMonthly: 999,
    maxUsers: 50,
    modules: [...CORE, 'projects', 'hr', 'marketing', 'assistant'],
    blurb: 'Adds delivery, HR, Meta ads and the AI assistant',
  },
  ENTERPRISE: { label: 'Enterprise', pricePerUserMonthly: null, maxUsers: 10_000, modules: 'all', blurb: 'Unlimited scale, custom setup and support' },
};

export function planIncludes(plan: Plan, module: ModuleKey): boolean {
  const modules = PLANS[plan].modules;
  return modules === 'all' || modules.includes(module);
}
