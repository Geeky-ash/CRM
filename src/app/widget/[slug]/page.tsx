import { notFound } from 'next/navigation';
import { ChatWidget } from '@/components/ChatWidget';
import { db } from '@/lib/db';
import { isModuleEnabled } from '@/lib/modules';
import { getSetting } from '@/lib/settings';

export const metadata = { title: 'Chat', robots: { index: false } };

/** Public chat page, framed on the company's website by the embed script. */
export default async function WidgetPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const org = await db.organization.findUnique({ where: { slug }, select: { id: true, name: true, brandColor: true, status: true, plan: true, enabledModules: true } });
  if (!org || org.status !== 'ACTIVE' || !isModuleEnabled(org, 'assistant') || !(await getSetting(db, org.id, 'assistant.websiteChat'))) notFound();
  const greeting = String(await getSetting(db, org.id, 'assistant.greeting'));
  return <ChatWidget slug={slug} company={org.name} greeting={greeting} color={/^#[0-9a-f]{6}$/i.test(org.brandColor) ? org.brandColor : '#2952e3'} />;
}
