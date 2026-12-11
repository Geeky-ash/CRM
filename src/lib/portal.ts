import { notFound, redirect } from 'next/navigation';
import { forbidden } from '@/lib/api';
import type { AuthContext } from '@/lib/auth';

/** The client record behind a portal login (null when the login is not linked to a client). */
export async function portalClient(auth: AuthContext) {
  if (auth.role !== 'CLIENT') return null;
  return auth.db.client.findFirst({ where: { portalUserId: auth.user.id } });
}

/** For pages: staff go to their workspace; a client login without a client record sees a 404. */
export async function requirePortalClient(auth: AuthContext) {
  if (auth.role !== 'CLIENT') redirect('/');
  const client = await portalClient(auth);
  if (!client) notFound();
  return client;
}

/** For APIs. */
export async function requirePortalClientApi(auth: AuthContext) {
  const client = await portalClient(auth);
  if (!client) throw forbidden();
  return client;
}
