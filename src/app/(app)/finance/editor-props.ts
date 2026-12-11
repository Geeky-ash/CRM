import type { AuthContext } from '@/lib/auth';
import { localeFor } from '@/lib/format';
import { getSetting } from '@/lib/settings';

/** Props every document editor needs: catalogue, tax system, seller state, default GST rate. */
export async function editorBase(auth: AuthContext) {
  const { db, org } = auth;
  const [catalog, rate] = await Promise.all([db.catalogItem.findMany({ orderBy: { name: 'asc' }, take: 1000 }), getSetting(db, org.id, 'invoice.defaultGstRate')]);
  return {
    catalog: catalog.map((c) => ({ id: c.id, name: c.name, taxCode: c.taxCode, unitPrice: c.unitPrice.toString(), taxRate: c.taxRate.toString() })),
    currency: org.currency,
    locale: localeFor(org.country),
    taxSystem: org.taxSystem,
    sellerState: org.stateCode,
    defaultRate: org.taxSystem === 'NONE' ? '0' : String(rate),
  };
}
