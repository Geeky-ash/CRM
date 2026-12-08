import { ModulePlaceholder } from '@/components/ModulePlaceholder';
import { requireModule } from '@/lib/auth';
import { moduleMetadata } from '@/lib/module-page';

export const generateMetadata = () => moduleMetadata('/assistant');

export default async function AssistantPage() {
  const auth = await requireModule('/assistant');
  return <ModulePlaceholder href="/assistant" terms={auth.org.terms} />;
}
