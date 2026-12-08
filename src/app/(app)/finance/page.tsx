import { ModulePlaceholder } from '@/components/ModulePlaceholder';
import { requireModule } from '@/lib/auth';
import { moduleMetadata } from '@/lib/module-page';

export const generateMetadata = () => moduleMetadata('/finance');

export default async function FinancePage() {
  const auth = await requireModule('/finance');
  return <ModulePlaceholder href="/finance" terms={auth.org.terms} />;
}
