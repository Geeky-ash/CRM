import { randomBytes } from 'node:crypto';
import type { Industry, Prisma } from '@prisma/client';
import { MODULE_KEYS } from '@/lib/module-keys';
import { TRIAL_DAYS } from '@/lib/plans';
import { DEFAULT_SETTINGS } from '@/lib/settings-defaults';
import { INDUSTRY_TEMPLATES } from '@/lib/templates';

export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'company'
  );
}

/** A slug no other company uses: "acme", then "acme-3f9a" if taken. */
async function uniqueSlug(tx: Prisma.TransactionClient, name: string) {
  const base = slugify(name);
  if (!(await tx.organization.findUnique({ where: { slug: base } }))) return base;
  return `${base}-${randomBytes(3).toString('hex')}`;
}

export interface NewOrganization {
  name: string;
  industry: Industry;
  ownerUserId: string;
  ownerDesignation?: string;
}

/**
 * Creates a company on a free trial, makes the owner its admin and applies the industry template:
 * terminology, modules, pipeline and stages, custom fields, departments and settings.
 * Must run inside a transaction on the root (unscoped) client.
 */
export async function createOrganization(tx: Prisma.TransactionClient, input: NewOrganization) {
  const template = INDUSTRY_TEMPLATES[input.industry];
  const org = await tx.organization.create({
    data: {
      name: input.name.trim(),
      slug: await uniqueSlug(tx, input.name),
      industry: input.industry,
      plan: 'TRIAL',
      trialEndsAt: new Date(Date.now() + TRIAL_DAYS * 86_400_000),
      terminology: template.terminology as unknown as Prisma.InputJsonValue,
      enabledModules: template.modules.filter((m) => (MODULE_KEYS as readonly string[]).includes(m)),
    },
  });
  const organizationId = org.id;

  const departments = await Promise.all(
    template.departments.map((name) => tx.department.create({ data: { organizationId, name } }))
  );

  await tx.membership.create({
    data: {
      organizationId,
      userId: input.ownerUserId,
      role: 'ADMIN',
      designation: input.ownerDesignation || 'Owner',
      departmentId: departments[0]?.id,
      lastUsedAt: new Date(),
    },
  });

  await tx.pipeline.create({
    data: {
      organizationId,
      name: template.pipelineName,
      isDefault: true,
      stages: {
        create: template.stages.map((s, i) => ({ organizationId, name: s.name, kind: s.kind, probability: s.probability, sortOrder: i })),
      },
    },
  });

  await tx.customFieldDef.createMany({
    data: template.fields.map((f, i) => ({
      organizationId,
      entity: f.entity,
      key: f.key,
      label: f.label,
      type: f.type,
      options: f.options ?? [],
      required: f.required ?? false,
      showInList: f.showInList ?? false,
      sortOrder: i,
    })),
  });

  const settings = { ...DEFAULT_SETTINGS, ...template.settings };
  await tx.setting.createMany({
    data: Object.entries(settings).map(([key, value]) => ({ organizationId, key, value: value as Prisma.InputJsonValue })),
  });

  return org;
}
