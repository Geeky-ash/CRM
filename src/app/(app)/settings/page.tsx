import { ModulePlaceholder } from '@/components/ModulePlaceholder';
import { requireModule } from '@/lib/auth';
import { moduleByHref } from '@/lib/modules';

export const metadata = { title: moduleByHref('/settings').label };

export default async function SettingsPage() {
  await requireModule('/settings');
  return <ModulePlaceholder href="/settings" />;
}
