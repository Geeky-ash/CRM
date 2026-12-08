import { ModulePlaceholder } from '@/components/ModulePlaceholder';
import { requireModule } from '@/lib/auth';
import { moduleByHref } from '@/lib/modules';

export const metadata = { title: moduleByHref('/projects').label };

export default async function ProjectsPage() {
  await requireModule('/projects');
  return <ModulePlaceholder href="/projects" />;
}
