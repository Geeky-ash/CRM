/**
 * The app's modules: sidebar entries, who may open them, and what each still has to deliver.
 * A module shows when the user's role has the permission, the company's plan includes it and
 * the company has it switched on. `planned` doubles as the build roadmap.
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
  /** False while the module is still a placeholder; the nav marks it "Soon". */
  ready: boolean;
  planned: string[];
}

export const MODULES: AppModule[] = [
  {
    key: 'dashboard',
    ready: true,
    href: '/dashboard',
    label: () => 'Dashboard',
    anyOf: ['dashboard.view'],
    description: () => 'Key numbers and alerts for your role.',
    planned: ['Revenue, collections and outstanding with date filters', 'Department-wise performance and alerts'],
  },
  {
    key: 'leads',
    ready: true,
    href: '/leads',
    label: (t) => t.lead.many,
    anyOf: ['leads.view.own', 'leads.view.all'],
    description: (t) => `${t.lead.many}, follow-ups and conversion.`,
    planned: ['Kanban board by stage', 'Detail page: timeline, call notes, follow-ups', 'Convert to customer + project/booking + invoice', 'CSV import/export, bulk assign'],
  },
  {
    key: 'marketing',
    ready: false,
    href: '/marketing',
    label: () => 'Meta Ads',
    anyOf: ['marketing.view'],
    description: () => 'Ad accounts, campaigns and lead-form ingestion.',
    planned: ['Connect Meta per company (OAuth)', 'Lead Ads webhook routed by page id', 'Scheduled campaign sync: spend, CPL', 'Sync error log'],
  },
  {
    key: 'sales',
    ready: false,
    href: '/sales',
    label: () => 'Sales Targets',
    anyOf: ['sales.targets.view'],
    description: () => 'Targets, achievement and incentives.',
    planned: ['Daily, weekly, monthly targets per person and team', 'Achievement from won deals', 'Incentive approval and payout'],
  },
  {
    key: 'clients',
    ready: false,
    href: '/clients',
    label: (t) => t.client.many,
    anyOf: ['clients.view'],
    description: (t) => `${t.client.one} profiles, requirements and portal access.`,
    planned: ['360° profile: quotations, invoices, projects, conversations', 'Requirement forms with attachments and approvals', 'Portal logins'],
  },
  {
    key: 'projects',
    ready: false,
    href: '/projects',
    label: (t) => t.project.many,
    anyOf: ['projects.view.assigned', 'projects.view.all'],
    description: (t) => `${t.project.many}: milestones or instalments, ${t.task.many.toLowerCase()} and progress.`,
    planned: ['Task board', 'Milestones / payment instalments with billing', 'Overdue reminders', 'Final invoice on completion (once)'],
  },
  {
    key: 'chat',
    ready: false,
    href: '/chat',
    label: () => 'Chat',
    anyOf: ['chat.use'],
    description: () => 'Team groups and project rooms; internal kept apart from client-visible.',
    planned: ['Channels with explicit membership', 'Threads, mentions, attachments', 'Live updates'],
  },
  {
    key: 'hr',
    ready: false,
    href: '/hr',
    label: () => 'HR & Attendance',
    anyOf: ['hr.self'],
    description: () => 'Attendance, leave, permissions and employee profiles.',
    planned: ['Check-in/out with exceptions', 'Leave and permissions with approval and balances', 'Employee directory'],
  },
  {
    key: 'finance',
    ready: false,
    href: '/finance',
    label: () => 'Finance',
    anyOf: ['finance.view'],
    description: () => 'Quotations, tax invoices, payments and bookkeeping.',
    planned: ['Quotation → invoice; advance, milestone, final billing', 'Partial payments with receipts', 'Automatic overdue reminders', 'Cashbook, parties, catalogue, purchases'],
  },
  {
    key: 'reports',
    ready: false,
    href: '/reports',
    label: () => 'Reports',
    anyOf: ['reports.view'],
    description: () => 'Marketing, sales, project, HR and finance reports with export.',
    planned: ['Reports per department', 'CSV/PDF export', 'Audit log viewer'],
  },
  {
    key: 'assistant',
    ready: false,
    href: '/assistant',
    label: () => 'AI Assistant',
    anyOf: ['assistant.manage'],
    description: () => 'Website chatbot, WhatsApp replies and your service catalogue.',
    planned: ['Service/package catalogue', 'Embeddable website chat per company', 'WhatsApp inbox with AI pause/resume'],
  },
  {
    key: 'settings',
    ready: true,
    href: '/settings',
    label: () => 'Settings',
    anyOf: ['users.manage', 'settings.manage'],
    description: () => 'Company profile, team, pipeline, fields, modules and plan.',
    planned: [],
  },
  {
    key: 'portal',
    ready: false,
    href: '/portal',
    label: () => 'My Account',
    anyOf: ['portal.use'],
    description: (t) => `Your ${t.project.many.toLowerCase()}, invoices and requests.`,
    planned: ['Progress and milestones', 'Invoices and payment status', 'Submit requirements and approve deliverables'],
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
