import { ModulePlaceholder } from '@/components/ModulePlaceholder';
import { requireModule } from '@/lib/auth';
import { moduleMetadata } from '@/lib/module-page';

export const generateMetadata = () => moduleMetadata('/clients');

export default async function ClientsPage() {
  const auth = await requireModule('/clients');
  return <ModulePlaceholder href="/clients" terms={auth.org.terms} />;
}
