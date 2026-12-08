import { ModulePlaceholder } from '@/components/ModulePlaceholder';
import { requireModule } from '@/lib/auth';
import { moduleByHref } from '@/lib/modules';

export const metadata = { title: moduleByHref('/hr').label };

export default async function HrPage() {
  await requireModule('/hr');
  return <ModulePlaceholder href="/hr" />;
}
