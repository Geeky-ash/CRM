import { ModulePlaceholder } from '@/components/ModulePlaceholder';
import { requireModule } from '@/lib/auth';
import { moduleMetadata } from '@/lib/module-page';

export const generateMetadata = () => moduleMetadata('/chat');

export default async function ChatPage() {
  const auth = await requireModule('/chat');
  return <ModulePlaceholder href="/chat" terms={auth.org.terms} />;
}
