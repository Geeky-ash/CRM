/**
 * Optional, idempotent seed for a self-hosted install. Companies normally sign up at /signup.
 * When no company exists yet and ADMIN_EMAIL / ADMIN_PASSWORD are set, this creates the first
 * company (from the SEED_INDUSTRY template) with that person as its admin. It never creates demo
 * accounts with known passwords.
 */
import { Industry, PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { createOrganization } from '../src/lib/orgs';


const prisma = new PrismaClient();
const MIN_PASSWORD_LENGTH = 10;

async function main() {
  if ((await prisma.organization.count()) > 0) {
    console.log('Companies exist; nothing to seed.');
    return;
  }

  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!email) {
    console.log('No ADMIN_EMAIL set; skipping. Create a company at /signup instead.');
    return;
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`ADMIN_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }

  const industry = (process.env.SEED_INDUSTRY || 'AGENCY').toUpperCase() as Industry;
  if (!Object.values(Industry).includes(industry)) {
    throw new Error(`SEED_INDUSTRY must be one of ${Object.values(Industry).join(', ')}.`);
  }

  await prisma.$transaction(async (tx) => {
    const user =
      (await tx.user.findUnique({ where: { email } })) ??
      (await tx.user.create({
        data: {
          email,
          name: process.env.ADMIN_NAME || 'Administrator',
          passwordHash: await bcrypt.hash(password, 12),
          isPlatformAdmin: true,
        },
      }));
    const org = await createOrganization(tx, {
      name: process.env.COMPANY_NAME || 'My Company',
      industry,
      ownerUserId: user.id,
      ownerDesignation: 'Owner',
    });
    await tx.organization.update({
      where: { id: org.id },
      data: {
        taxId: process.env.COMPANY_TAX_ID || null,
        stateCode: process.env.COMPANY_STATE_CODE || null,
        address: process.env.COMPANY_ADDRESS || null,
        // A self-hosted install owns its software: no trial clock, and every module can be switched on in Settings.
        plan: 'ENTERPRISE',
        trialEndsAt: null,
      },
    });
    console.log(`Created company "${org.name}" (${industry}) with admin ${email}.`);
  });
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
