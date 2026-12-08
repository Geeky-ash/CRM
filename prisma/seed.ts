/**
 * Idempotent seed: default settings and departments always; the first admin only when no users exist.
 * Never creates demo accounts with known passwords.
 */
import { PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { DEFAULT_SETTINGS } from '../src/lib/settings-defaults';

const prisma = new PrismaClient();

const DEPARTMENTS = [
  { name: 'Management', code: 'MGMT' },
  { name: 'Sales', code: 'SALES' },
  { name: 'Engineering', code: 'ENG' },
  { name: 'Marketing', code: 'MKT' },
  { name: 'Human Resources', code: 'HR' },
  { name: 'Finance', code: 'FIN' },
];

async function main() {
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await prisma.setting.upsert({ where: { key }, update: {}, create: { key, value: value as object } });
  }
  for (const d of DEPARTMENTS) {
    await prisma.department.upsert({ where: { code: d.code }, update: {}, create: d });
  }

  if ((await prisma.user.count()) > 0) {
    console.log('Users exist; skipping admin creation.');
    return;
  }

  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!email || password.length < 12) {
    throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters) to create the first administrator.');
  }
  const mgmt = await prisma.department.findUnique({ where: { code: 'MGMT' } });
  await prisma.user.create({
    data: {
      email,
      name: process.env.ADMIN_NAME || 'Administrator',
      role: Role.ADMIN,
      designation: 'Super Admin',
      passwordHash: await bcrypt.hash(password, 12),
      departmentId: mgmt?.id,
    },
  });
  console.log(`Created administrator ${email}.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
