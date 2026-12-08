/**
 * The app's modules: sidebar entries, who may open them, and what each still has to deliver.
 * `planned` doubles as the build roadmap and is shown on placeholder pages.
 */
import type { Role } from '@prisma/client';
import { hasAnyPermission, type Permission } from '@/lib/permissions';

export type ModuleIcon =
  | 'dashboard'
  | 'leads'
  | 'marketing'
  | 'sales'
  | 'clients'
  | 'projects'
  | 'chat'
  | 'hr'
  | 'finance'
  | 'reports'
  | 'assistant'
  | 'settings'
  | 'portal';

export interface AppModule {
  href: string;
  label: string;
  icon: ModuleIcon;
  anyOf: Permission[];
  description: string;
  planned: string[];
}

export const MODULES: AppModule[] = [
  {
    href: '/dashboard',
    label: 'Dashboard',
    icon: 'dashboard',
    anyOf: ['dashboard.view'],
    description: 'Key numbers and alerts for your role.',
    planned: [
      'Leads, conversions, active and completed projects, pending tasks',
      'Sales, revenue, payments received, outstanding and overdue invoices with date filters',
      'Department-wise performance and actionable alerts',
    ],
  },
  {
    href: '/leads',
    label: 'Leads',
    icon: 'leads',
    anyOf: ['leads.view.own', 'leads.view.all'],
    description: 'Pipeline, follow-ups and conversion.',
    planned: [
      'Kanban pipeline by stage',
      'Lead detail: activity timeline, call notes, follow-up scheduling with reminders',
      'Convert won lead to client + project + milestones + advance invoice',
      'CSV export and bulk assignment',
    ],
  },
  {
    href: '/marketing',
    label: 'Meta Ads',
    icon: 'marketing',
    anyOf: ['marketing.view'],
    description: 'Ad accounts, campaigns and lead-form ingestion.',
    planned: [
      'Lead Ads webhook with signature check and de-duplication',
      'Scheduled campaign sync: spend, impressions, clicks, CPL',
      'Sync error log and account reconnection',
    ],
  },
  {
    href: '/sales',
    label: 'Sales Targets',
    icon: 'sales',
    anyOf: ['sales.targets.view'],
    description: 'Targets, achievement and incentives.',
    planned: ['Daily, weekly and monthly targets per person and team', 'Achievement from won deals', 'Incentive approval and payout'],
  },
  {
    href: '/clients',
    label: 'Clients',
    icon: 'clients',
    anyOf: ['clients.view'],
    description: 'Client profiles, requirements and portal access.',
    planned: [
      'Client 360: requirements, quotations, invoices, projects, conversations',
      'Structured requirement forms with attachments, revisions and approvals',
      'Portal login creation, domain renewal reminders',
    ],
  },
  {
    href: '/projects',
    label: 'Projects',
    icon: 'projects',
    anyOf: ['projects.view.assigned', 'projects.view.all'],
    description: 'Delivery: milestones, tasks and progress.',
    planned: [
      'Task board: Pending, In Progress, Review, Completed',
      'Milestones with approvals and billing',
      'Overdue task reminders (worker sweep)',
      'Completion triggers the final invoice exactly once',
      'AI task planner (proposal reviewed before saving)',
    ],
  },
  {
    href: '/chat',
    label: 'Chat',
    icon: 'chat',
    anyOf: ['chat.use'],
    description: 'Team groups and project rooms, internal kept apart from client-visible.',
    planned: ['Channels with explicit membership', 'Threads, mentions, reactions, attachments', 'Live updates across instances'],
  },
  {
    href: '/hr',
    label: 'HR & Attendance',
    icon: 'hr',
    anyOf: ['hr.self'],
    description: 'Attendance, leave, permissions and employee profiles.',
    planned: [
      'Check-in/out with exceptions (late, half-day, missing checkout)',
      'Leave and short permissions with manager approval and balances',
      'Employee directory with departments and reporting managers',
    ],
  },
  {
    href: '/finance',
    label: 'Finance',
    icon: 'finance',
    anyOf: ['finance.view'],
    description: 'Quotations, GST invoices, payments and bookkeeping.',
    planned: [
      'Quotation → invoice conversion; advance, milestone and final billing',
      'Partial payments with receipts',
      'Automatic overdue reminders that stop when paid',
      'Cashbook, parties, catalogue and purchase bills',
    ],
  },
  {
    href: '/reports',
    label: 'Reports',
    icon: 'reports',
    anyOf: ['reports.view'],
    description: 'Marketing, sales, project, HR and finance reports with export.',
    planned: ['Report builder per department', 'CSV/PDF export', 'Audit log viewer'],
  },
  {
    href: '/assistant',
    label: 'AI Assistant',
    icon: 'assistant',
    anyOf: ['assistant.manage'],
    description: 'Service packages and website/WhatsApp conversations.',
    planned: ['Service package catalogue', 'Website chat transcripts', 'WhatsApp inbox with AI pause/resume'],
  },
  {
    href: '/settings',
    label: 'Settings',
    icon: 'settings',
    anyOf: ['users.manage', 'settings.manage'],
    description: 'Users, roles and business rules.',
    planned: ['User management with invite emails', 'Business rules editor (Setting table)', 'Integrations status'],
  },
  {
    href: '/portal',
    label: 'My Projects',
    icon: 'portal',
    anyOf: ['portal.use'],
    description: 'Your projects, invoices and requirements.',
    planned: ['Project progress and milestones', 'Invoices and payment status', 'Submit requirements and approve deliverables'],
  },
];

export function modulesFor(role: Role): AppModule[] {
  return MODULES.filter((m) => hasAnyPermission(role, m.anyOf));
}

export function moduleByHref(href: string): AppModule {
  const found = MODULES.find((m) => m.href === href);
  if (!found) throw new Error(`Unknown module ${href}`);
  return found;
}
