import type { NotificationType } from '@prisma/client';
import type { Db } from '@/lib/db';

export interface NotificationInput {
  type?: NotificationType;
  title: string;
  body: string;
  link?: string;
}

/** In-app notifications for specific users. Email/WhatsApp delivery is queued as jobs. */
export async function notify(db: Db, userIds: (string | null | undefined)[], input: NotificationInput) {
  const recipients = [...new Set(userIds.filter((id): id is string => Boolean(id)))];
  if (!recipients.length) return;
  await db.notification.createMany({ data: recipients.map((userId) => ({ userId, ...input })) });
}

export async function adminIds(db: Db): Promise<string[]> {
  const admins = await db.user.findMany({ where: { role: 'ADMIN', active: true }, select: { id: true } });
  return admins.map((a) => a.id);
}
