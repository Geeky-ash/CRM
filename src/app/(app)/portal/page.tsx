import { ModulePlaceholder } from '@/components/ModulePlaceholder';
import { requireModule } from '@/lib/auth';
import { moduleMetadata } from '@/lib/module-page';

export const generateMetadata = () => moduleMetadata('/portal');

export default async function PortalPage() {
  const auth = await requireModule('/portal');
  return <ModulePlaceholder href="/portal" terms={auth.org.terms} />;
}
