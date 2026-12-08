import { ModulePlaceholder } from '@/components/ModulePlaceholder';
import { requireModule } from '@/lib/auth';
import { moduleByHref } from '@/lib/modules';

export const metadata = { title: moduleByHref('/clients').label };

export default async function ClientsPage() {
  await requireModule('/clients');
  return <ModulePlaceholder href="/clients" />;
}
