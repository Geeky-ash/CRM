import type { NotificationType } from '@prisma/client';
import type { Db } from '@/lib/db';

export interface NotificationInput {
  type?: NotificationType;
  title: string;
  body: string;
  link?: string;
}

/** In-app notifications for specific people in one company. Email/WhatsApp delivery is queued as jobs. */
export async function notify(db: Db, organizationId: string, userIds: (string | null | undefined)[], input: NotificationInput) {
  const recipients = [...new Set(userIds.filter((id): id is string => Boolean(id)))];
  if (!recipients.length) return;
  await db.notification.createMany({ data: recipients.map((userId) => ({ organizationId, userId, ...input })) });
}

/** User ids of the company's active admins. */
export async function adminIds(db: Db, organizationId: string): Promise<string[]> {
  const admins = await db.membership.findMany({
    where: { organizationId, role: 'ADMIN', status: 'ACTIVE' },
    select: { userId: true },
  });
  return admins.map((a) => a.userId);
}
