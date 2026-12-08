import { ModulePlaceholder } from '@/components/ModulePlaceholder';
import { requireModule } from '@/lib/auth';
import { moduleMetadata } from '@/lib/module-page';

export const generateMetadata = () => moduleMetadata('/sales');

export default async function SalesPage() {
  const auth = await requireModule('/sales');
  return <ModulePlaceholder href="/sales" terms={auth.org.terms} />;
}
