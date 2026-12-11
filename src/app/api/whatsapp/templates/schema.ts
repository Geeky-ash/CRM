import { z } from 'zod';
import { VARIABLES } from '@/lib/wa-automation';

const keys = VARIABLES.map((v) => v.key);
export const TemplateSchema = z
  .object({
    name: z.string().trim().regex(/^[a-z0-9_]{1,512}$/, 'Lowercase letters, digits and _ only, exactly as approved in Meta'),
    language: z.string().trim().regex(/^[a-z]{2}(_[A-Z]{2})?$/, 'Like en or en_US').default('en'),
    category: z.enum(['UTILITY', 'MARKETING', 'AUTHENTICATION']).default('UTILITY'),
    body: z.string().trim().min(1, 'Paste the template text').max(1024),
    variables: z.preprocess((v) => (typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : v), z.array(z.string()).max(20).default([])),
    active: z.boolean().default(true),
  })
  .superRefine((t, ctx) => {
    const unknown = t.variables.filter((k) => !keys.includes(k));
    if (unknown.length) ctx.addIssue({ code: 'custom', path: ['variables'], message: `Unknown: ${unknown.join(', ')}` });
    const slots = new Set([...t.body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]))).size;
    if (slots !== t.variables.length) ctx.addIssue({ code: 'custom', path: ['variables'], message: `The text has ${slots} placeholder${slots === 1 ? '' : 's'}; give exactly that many variables, in order.` });
  });
