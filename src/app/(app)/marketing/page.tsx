import { ModulePlaceholder } from '@/components/ModulePlaceholder';
import { requireModule } from '@/lib/auth';
import { moduleMetadata } from '@/lib/module-page';

export const generateMetadata = () => moduleMetadata('/marketing');

export default async function MarketingPage() {
  const auth = await requireModule('/marketing');
  return <ModulePlaceholder href="/marketing" terms={auth.org.terms} />;
}
