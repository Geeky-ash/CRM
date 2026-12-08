import { ModulePlaceholder } from '@/components/ModulePlaceholder';
import { requireModule } from '@/lib/auth';
import { moduleMetadata } from '@/lib/module-page';

export const generateMetadata = () => moduleMetadata('/projects');

export default async function ProjectsPage() {
  const auth = await requireModule('/projects');
  return <ModulePlaceholder href="/projects" terms={auth.org.terms} />;
}
