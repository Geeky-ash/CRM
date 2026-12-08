/**
 * Validation for company-defined custom fields. Values are stored in each record's `customFields`
 * JSON keyed by the field's `key`; unknown keys are dropped, archived fields are kept untouched.
 */
import type { CustomFieldDef, FieldEntity } from '@prisma/client';
import { z } from 'zod';
import type { Db } from '@/lib/db';

export type FieldDef = Pick<CustomFieldDef, 'key' | 'label' | 'type' | 'options' | 'required' | 'archived'>;

function schemaFor(def: FieldDef): z.ZodType {
  const text = (max: number) => z.string().trim().max(max);
  switch (def.type) {
    case 'TEXT':
      return text(500);
    case 'LONG_TEXT':
      return text(5000);
    case 'NUMBER':
      return z.coerce.number().finite();
    case 'MONEY':
      return z.union([z.number(), z.string()]).transform((v, ctx) => {
        const s = String(v).trim();
        if (!/^\d{1,12}(\.\d{1,2})?$/.test(s)) {
          ctx.addIssue({ code: 'custom', message: 'Enter an amount, up to 2 decimals.' });
          return z.NEVER;
        }
        return s;
      });
    case 'DATE':
      return z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
    case 'SELECT':
      return z.enum(def.options as [string, ...string[]]);
    case 'MULTI_SELECT':
      return z.array(z.enum(def.options as [string, ...string[]]));
    case 'CHECKBOX':
      return z.union([z.boolean(), z.enum(['true', 'false', 'on'])]).transform((v) => v === true || v === 'true' || v === 'on');
    case 'PHONE':
      return text(30).regex(/^[+\d][\d\s-]{5,}$/, 'Enter a valid phone number');
    case 'EMAIL':
      return z.string().trim().toLowerCase().email();
    case 'URL':
      return z.string().trim().url();
  }
}

const isEmpty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

/**
 * Checks submitted custom values against the company's field definitions.
 * `existing` is merged in for partial updates. Throws a ZodError whose paths are `customFields.<key>` (one segment, so form errors map per field).
 */
export function validateCustomFields(defs: FieldDef[], input: unknown, existing: Record<string, unknown> = {}, partial = false) {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const result: Record<string, unknown> = { ...existing };
  const issues: z.core.$ZodIssue[] = [];

  for (const def of defs) {
    if (def.archived) continue;
    const provided = Object.prototype.hasOwnProperty.call(raw, def.key);
    if (partial && !provided) continue;
    const value = raw[def.key];
    if (isEmpty(value)) {
      if (def.required) issues.push({ code: 'custom', path: [`customFields.${def.key}`], message: `${def.label} is required`, input: value });
      else delete result[def.key];
      continue;
    }
    const parsed = schemaFor(def).safeParse(value);
    if (parsed.success) result[def.key] = parsed.data;
    else issues.push({ code: 'custom', path: [`customFields.${def.key}`], message: `${def.label}: ${parsed.error.issues[0]?.message}`, input: value });
  }

  if (issues.length) throw new z.ZodError(issues);
  return result;
}

export function loadFieldDefs(db: Db, entity: FieldEntity) {
  return db.customFieldDef.findMany({ where: { entity, archived: false }, orderBy: { sortOrder: 'asc' } });
}
