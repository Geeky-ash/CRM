import { ModulePlaceholder } from '@/components/ModulePlaceholder';
import { requireModule } from '@/lib/auth';
import { moduleByHref } from '@/lib/modules';

export const metadata = { title: moduleByHref('/finance').label };

export default async function FinancePage() {
  await requireModule('/finance');
  return <ModulePlaceholder href="/finance" />;
}
