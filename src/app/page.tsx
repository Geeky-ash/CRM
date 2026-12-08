import { redirect } from 'next/navigation';
import { requirePageAuth } from '@/lib/auth';
import { modulesFor } from '@/lib/modules';

/** Sends each person to the first module their role can open in their current company. */
export default async function Home() {
  const auth = await requirePageAuth();
  redirect(modulesFor(auth.role, auth.org)[0]?.href ?? '/settings');
}
