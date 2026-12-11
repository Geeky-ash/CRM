import type { OrgContext } from '@/lib/auth';
import { db as rootDb } from '@/lib/db';

/** Seller block for printed documents (company profile from Settings). */
export async function sellerFor(org: OrgContext) {
  const o = await rootDb.organization.findUnique({ where: { id: org.id }, select: { name: true, address: true, taxId: true, phone: true, email: true, logoUrl: true } });
  return o ?? { name: org.name };
}

export const taxLabelFor = (org: Pick<OrgContext, 'taxSystem'>) => (org.taxSystem === 'GST_IN' ? 'GSTIN' : org.taxSystem === 'VAT' ? 'VAT no.' : 'Tax no.');
