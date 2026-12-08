import { ModulePlaceholder } from '@/components/ModulePlaceholder';
import { requireModule } from '@/lib/auth';
import { moduleByHref } from '@/lib/modules';

export const metadata = { title: moduleByHref('/marketing').label };

export default async function MarketingPage() {
  await requireModule('/marketing');
  return <ModulePlaceholder href="/marketing" />;
}
