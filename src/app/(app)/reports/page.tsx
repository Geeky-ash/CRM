import { ModulePlaceholder } from '@/components/ModulePlaceholder';
import { requireModule } from '@/lib/auth';
import { moduleByHref } from '@/lib/modules';

export const metadata = { title: moduleByHref('/reports').label };

export default async function ReportsPage() {
  await requireModule('/reports');
  return <ModulePlaceholder href="/reports" />;
}
