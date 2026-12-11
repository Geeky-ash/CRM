import { ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { logAudit } from '@/lib/page';
import { PartySchema } from './schema';

export const POST = route(async (request) => {
  const auth = await requireModuleApi('/finance', 'finance.manage');
  const input = await parseBody(request, PartySchema);
  const party = await auth.db.$transaction(async (tx) => {
    const p = await tx.party.create({ data: { ...input, openingBalance: input.openingBalance ?? '0', organizationId: auth.org.id } });
    await logAudit(tx, auth, request, { action: 'CREATE', entity: 'Party', entityId: p.id, summary: `Party ${p.name}` });
    return p;
  });
  return ok(party, 201);
});
