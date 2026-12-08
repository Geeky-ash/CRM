import { ModulePlaceholder } from '@/components/ModulePlaceholder';
import { requireModule } from '@/lib/auth';
import { moduleMetadata } from '@/lib/module-page';

export const generateMetadata = () => moduleMetadata('/hr');

export default async function HrPage() {
  const auth = await requireModule('/hr');
  return <ModulePlaceholder href="/hr" terms={auth.org.terms} />;
}
