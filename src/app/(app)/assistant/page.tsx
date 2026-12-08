import { ModulePlaceholder } from '@/components/ModulePlaceholder';
import { requireModule } from '@/lib/auth';
import { moduleByHref } from '@/lib/modules';

export const metadata = { title: moduleByHref('/assistant').label };

export default async function AssistantPage() {
  await requireModule('/assistant');
  return <ModulePlaceholder href="/assistant" />;
}
