import { ModulePlaceholder } from '@/components/ModulePlaceholder';
import { requireModule } from '@/lib/auth';
import { moduleMetadata } from '@/lib/module-page';

export const generateMetadata = () => moduleMetadata('/reports');

export default async function ReportsPage() {
  const auth = await requireModule('/reports');
  return <ModulePlaceholder href="/reports" terms={auth.org.terms} />;
}
