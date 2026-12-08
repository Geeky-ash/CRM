import { ModulePlaceholder } from '@/components/ModulePlaceholder';
import { requireModule } from '@/lib/auth';
import { moduleByHref } from '@/lib/modules';

export const metadata = { title: moduleByHref('/portal').label };

export default async function PortalPage() {
  await requireModule('/portal');
  return <ModulePlaceholder href="/portal" />;
}
