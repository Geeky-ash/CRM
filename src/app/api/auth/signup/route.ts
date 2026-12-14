import { Industry } from '@prisma/client';
import { z } from 'zod';
import { clientIp, HttpError, parseBody, route } from '@/lib/api';
import { audit } from '@/lib/audit';
import { db } from '@/lib/db';
import { createOrganization } from '@/lib/orgs';
import { rateLimit } from '@/lib/rate-limit';
import { hashPassword, MIN_PASSWORD_LENGTH, signedInResponse } from '@/lib/sign-in';

const Body = z.object({
  companyName: z.string().trim().min(2, 'Enter your company name').max(120),
  industry: z.enum(Industry),
  name: z.string().trim().min(1, 'Enter your name').max(120),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`).max(200),
  phone: z.string().trim().max(30).optional(),
});

/** Self-serve sign-up: creates the company (on a trial), its owner and the industry setup. */
export const POST = route(async (request) => {
  const ip = clientIp(request) || 'unknown';
  if (!(await rateLimit(`signup:${ip}`, 5, 60 * 60_000))) throw new HttpError(429, 'Too many sign-ups from here. Try again later.');
  const input = await parseBody(request, Body);

  if (await db.user.findUnique({ where: { email: input.email } })) {
    throw new HttpError(409, 'An account with this email already exists. Sign in instead.', { email: ['Already registered'] });
  }

  const { user, org } = await db.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: { email: input.email, name: input.name, phone: input.phone, passwordHash: await hashPassword(input.password) },
    });
    const org = await createOrganization(tx, { name: input.companyName, industry: input.industry, ownerUserId: user.id });
    await audit(tx, { organizationId: org.id, actorId: user.id, action: 'CREATE', entity: 'Organization', entityId: org.id, summary: `Company created by ${user.name}`, ip });
    return { user, org };
  });

  // TODO: send a verification email once email delivery is configured.
  return signedInResponse(user, org.id, { organizationId: org.id, slug: org.slug }, 201);
});
