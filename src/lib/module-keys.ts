export const MODULE_KEYS = [
  'dashboard',
  'leads',
  'marketing',
  'sales',
  'clients',
  'projects',
  'chat',
  'hr',
  'finance',
  'reports',
  'assistant',
  'settings',
  'portal',
] as const;

export type ModuleKey = (typeof MODULE_KEYS)[number];

/** Always available, cannot be switched off. */
export const ALWAYS_ON: readonly ModuleKey[] = ['dashboard', 'settings', 'portal'];
