import { ModulePlaceholder } from '@/components/ModulePlaceholder';
import { requireModule } from '@/lib/auth';
import { moduleByHref } from '@/lib/modules';

export const metadata = { title: moduleByHref('/sales').label };

export default async function SalesPage() {
  await requireModule('/sales');
  return <ModulePlaceholder href="/sales" />;
}
