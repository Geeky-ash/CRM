/**
 * Permission-based access. Code checks permissions, never role names, so changing what a role
 * may do is a one-line edit here. Pure module: safe to import on the client for showing/hiding UI.
 * The server is still the only place access is enforced.
 */
import type { Role } from '@prisma/client';

export const PERMISSIONS = [
  'dashboard.view',
  'leads.view.own',
  'leads.view.all',
  'leads.create',
  'leads.edit',
  'leads.assign',
  'leads.convert',
  'leads.export',
  'marketing.view',
  'marketing.manage',
  'sales.targets.view',
  'sales.targets.manage',
  'clients.view',
  'clients.manage',
  'projects.view.assigned',
  'projects.view.all',
  'projects.manage',
  'tasks.update.own',
  'chat.use',
  'hr.self',
  'hr.manage',
  'finance.view',
  'finance.manage',
  'money.view',
  'reports.view',
  'audit.view',
  'assistant.manage',
  'whatsapp.use',
  'users.manage',
  'settings.manage',
  'portal.use',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const STAFF_BASE: Permission[] = ['dashboard.view', 'chat.use', 'hr.self'];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  ADMIN: PERMISSIONS.filter((p) => p !== 'portal.use'),
  SALES: [
    ...STAFF_BASE,
    'leads.view.own',
    'leads.create',
    'leads.edit',
    'leads.convert',
    'leads.export',
    'sales.targets.view',
    'clients.view',
    'projects.view.all',
    'finance.view',
    'money.view',
    'assistant.manage',
    'whatsapp.use',
  ],
  PROJECT_MANAGER: [
    ...STAFF_BASE,
    'leads.view.all',
    'leads.assign',
    'marketing.view',
    'clients.view',
    'clients.manage',
    'projects.view.all',
    'projects.manage',
    'tasks.update.own',
    'money.view',
    'reports.view',
  ],
  DEVELOPER: [...STAFF_BASE, 'projects.view.assigned', 'tasks.update.own'],
  HR: [
    ...STAFF_BASE,
    'hr.manage',
    'marketing.view',
    'sales.targets.view',
    'sales.targets.manage',
    'clients.view',
    'reports.view',
    'audit.view',
  ],
  FINANCE: [
    ...STAFF_BASE,
    'finance.view',
    'finance.manage',
    'money.view',
    'clients.view',
    'projects.view.all',
    'sales.targets.view',
    'reports.view',
    'audit.view',
  ],
  ADS_MANAGER: [
    ...STAFF_BASE,
    'marketing.view',
    'marketing.manage',
    'leads.view.all',
    'leads.assign',
    'leads.export',
  ],
  CLIENT: ['portal.use', 'chat.use'],
};

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function hasAnyPermission(role: Role, permissions: readonly Permission[]): boolean {
  return permissions.some((p) => hasPermission(role, p));
}

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Super Admin',
  SALES: 'Sales',
  PROJECT_MANAGER: 'Project Manager',
  DEVELOPER: 'Developer',
  HR: 'HR Manager',
  FINANCE: 'Finance Officer',
  ADS_MANAGER: 'Ads Manager',
  CLIENT: 'Client',
};
