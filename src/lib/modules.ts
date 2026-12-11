/**
 * The app's modules: sidebar entries and who may open them. A module shows when the user's role
 * has the permission, the company's plan includes it and the company has it switched on.
 */
import type { Plan, Role } from '@prisma/client';
import { ALWAYS_ON, type ModuleKey } from '@/lib/module-keys';
import { hasAnyPermission, type Permission } from '@/lib/permissions';
import { planIncludes } from '@/lib/plans';
import type { Terminology } from '@/lib/terminology';

export type { ModuleKey } from '@/lib/module-keys';

export interface AppModule {
  key: ModuleKey;
  href: string;
  label: (t: Terminology) => string;
  anyOf: Permission[];
  description: (t: Terminology) => string;
}

export const MODULES: AppModule[] = [
  {
    key: 'dashboard',
    href: '/dashboard',
    label: () => 'Dashboard',
    anyOf: ['dashboard.view'],
    description: () => 'Key numbers and alerts for your role.',
  },
  {
    key: 'leads',
    href: '/leads',
    label: (t) => t.lead.many,
    anyOf: ['leads.view.own', 'leads.view.all'],
    description: (t) => `${t.lead.many}, follow-ups and conversion.`,
  },
  {
    key: 'marketing',
    href: '/marketing',
    label: () => 'Meta Ads',
    anyOf: ['marketing.view'],
    description: () => 'Ad accounts, campaigns and lead-form ingestion.',
  },
  {
    key: 'sales',
    href: '/sales',
    label: () => 'Sales Targets',
    anyOf: ['sales.targets.view'],
    description: () => 'Targets, achievement and incentives.',
  },
  {
    key: 'clients',
    href: '/clients',
    label: (t) => t.client.many,
    anyOf: ['clients.view'],
    description: (t) => `${t.client.one} profiles, requirements and portal access.`,
  },
  {
    key: 'projects',
    href: '/projects',
    label: (t) => t.project.many,
    anyOf: ['projects.view.assigned', 'projects.view.all'],
    description: (t) => `${t.project.many}: milestones or instalments, ${t.task.many.toLowerCase()} and progress.`,
  },
  {
    key: 'chat',
    href: '/chat',
    label: () => 'Chat',
    anyOf: ['chat.use'],
    description: () => 'Team groups and project rooms; internal kept apart from client-visible.',
  },
  {
    key: 'hr',
    href: '/hr',
    label: () => 'HR & Attendance',
    anyOf: ['hr.self'],
    description: () => 'Attendance, leave, permissions and employee profiles.',
  },
  {
    key: 'finance',
    href: '/finance',
    label: () => 'Finance',
    anyOf: ['finance.view'],
    description: () => 'Quotations, tax invoices, payments and bookkeeping.',
  },
  {
    key: 'reports',
    href: '/reports',
    label: () => 'Reports',
    anyOf: ['reports.view'],
    description: () => 'Marketing, sales, project, HR and finance reports with export.',
  },
  {
    key: 'assistant',
    href: '/assistant',
    label: () => 'AI Assistant',
    anyOf: ['assistant.manage'],
    description: () => 'Website chatbot, WhatsApp replies and your service catalogue.',
  },
  {
    key: 'settings',
    href: '/settings',
    label: () => 'Settings',
    anyOf: ['users.manage', 'settings.manage'],
    description: () => 'Company profile, team, pipeline, fields, modules and plan.',
  },
  {
    key: 'portal',
    href: '/portal',
    label: () => 'My Account',
    anyOf: ['portal.use'],
    description: (t) => `Your ${t.project.many.toLowerCase()}, invoices and requests.`,
  },
];

export interface ModuleOrg {
  plan: Plan;
  enabledModules: string[];
}

/** Switched on for this company and included in its plan (ignores the user's role). */
export function isModuleEnabled(org: ModuleOrg, key: ModuleKey): boolean {
  if (!planIncludes(org.plan, key)) return false;
  return ALWAYS_ON.includes(key) || org.enabledModules.includes(key);
}

export function modulesFor(role: Role, org: ModuleOrg): AppModule[] {
  return MODULES.filter((m) => isModuleEnabled(org, m.key) && hasAnyPermission(role, m.anyOf));
}

export function moduleByHref(href: string): AppModule {
  const found = MODULES.find((m) => m.href === href);
  if (!found) throw new Error(`Unknown module ${href}`);
  return found;
}
