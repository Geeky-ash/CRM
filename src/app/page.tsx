import { redirect } from 'next/navigation';
import { requirePageUser } from '@/lib/auth';
import { modulesFor } from '@/lib/modules';

/** Sends each user to the first module their role can open. */
export default async function Home() {
  const user = await requirePageUser();
  redirect(modulesFor(user.role)[0]?.href ?? '/login');
}
