import { ModulePlaceholder } from '@/components/ModulePlaceholder';
import { requireModule } from '@/lib/auth';
import { moduleByHref } from '@/lib/modules';

export const metadata = { title: moduleByHref('/chat').label };

export default async function ChatPage() {
  await requireModule('/chat');
  return <ModulePlaceholder href="/chat" />;
}
