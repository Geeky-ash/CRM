import { z } from 'zod';
import { clientIp, HttpError, ok, parseBody, route } from '@/lib/api';
import { db } from '@/lib/db';
import { mailConfigured, sendMail } from '@/lib/mail';
import { createResetLink, RESET_TTL_MINUTES } from '@/lib/password-reset';
import { rateLimit } from '@/lib/rate-limit';

/**
 * POST { email } — emails a one-hour reset link. Always answers the same way, so it never reveals
 * whether an address has an account.
 */
export const POST = route(async (request) => {
  const ip = clientIp(request) || 'unknown';
  const { email } = await parseBody(request, z.object({ email: z.string().trim().toLowerCase().email('Enter a valid email') }));
  if (!(await rateLimit(`forgot:${ip}`, 10, 15 * 60_000)) || !(await rateLimit(`forgot:${email}`, 3, 15 * 60_000))) {
    throw new HttpError(429, 'Too many requests. Try again in a few minutes.');
  }
  if (!mailConfigured()) return ok({ emailed: false });
  const user = await db.user.findUnique({ where: { email } });
  if (user?.active) {
    const url = await createResetLink(db, user.id);
    await sendMail(user.email, 'Reset your password', {
      lines: [`Hi ${user.name.split(' ')[0]},`, 'Someone asked to reset the password for this account. If it was you, choose a new one below.', `The link works once, for ${RESET_TTL_MINUTES} minutes. If you did not ask for this, ignore this email.`],
      action: { label: 'Choose a new password', url },
    });
  }
  return ok({ emailed: true });
});
