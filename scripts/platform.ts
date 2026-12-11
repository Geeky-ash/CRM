/**
 * Platform administration from the command line (for whoever runs this install).
 *
 *   npm run platform -- list
 *   npm run platform -- plan <company-slug> <TRIAL|STARTER|GROWTH|ENTERPRISE>
 *   npm run platform -- extend-trial <company-slug> <days>
 *   npm run platform -- suspend <company-slug>
 *   npm run platform -- activate <company-slug>
 *
 * Suspending a company signs its people out on their next click and stops its public chat,
 * forms and automations. Nothing is deleted.
 */
import { Plan, PrismaClient } from '@prisma/client';

const db = new PrismaClient();

async function bySlug(slug?: string) {
  if (!slug) throw new Error('Give the company slug (see `list`).');
  const org = await db.organization.findUnique({ where: { slug } });
  if (!org) throw new Error(`No company with slug "${slug}".`);
  return org;
}

async function main() {
  const [cmd, a, b] = process.argv.slice(2);
  switch (cmd) {
    case 'list': {
      const orgs = await db.organization.findMany({ orderBy: { createdAt: 'asc' }, include: { _count: { select: { memberships: true } } } });
      console.table(
        orgs.map((o) => ({ slug: o.slug, name: o.name, plan: o.plan, status: o.status, trialEnds: o.trialEndsAt?.toISOString().slice(0, 10) ?? '', people: o._count.memberships, created: o.createdAt.toISOString().slice(0, 10) }))
      );
      break;
    }
    case 'plan': {
      const org = await bySlug(a);
      const plan = (b ?? '').toUpperCase() as Plan;
      if (!Object.values(Plan).includes(plan)) throw new Error(`Plan must be one of ${Object.values(Plan).join(', ')}.`);
      await db.organization.update({ where: { id: org.id }, data: { plan, trialEndsAt: plan === 'TRIAL' ? (org.trialEndsAt ?? new Date(Date.now() + 14 * 86_400_000)) : null } });
      console.log(`${org.name} is now on ${plan}.`);
      break;
    }
    case 'extend-trial': {
      const org = await bySlug(a);
      const days = Number(b);
      if (!Number.isInteger(days) || days < 1 || days > 365) throw new Error('Days must be 1–365.');
      const from = Math.max(Date.now(), org.trialEndsAt?.getTime() ?? 0);
      const until = new Date(from + days * 86_400_000);
      await db.organization.update({ where: { id: org.id }, data: { plan: 'TRIAL', trialEndsAt: until } });
      console.log(`${org.name}: trial now ends ${until.toISOString().slice(0, 10)}.`);
      break;
    }
    case 'suspend':
    case 'activate': {
      const org = await bySlug(a);
      await db.organization.update({ where: { id: org.id }, data: { status: cmd === 'suspend' ? 'SUSPENDED' : 'ACTIVE' } });
      console.log(`${org.name} is now ${cmd === 'suspend' ? 'suspended' : 'active'}.`);
      break;
    }
    default:
      console.log('Commands: list | plan <slug> <PLAN> | extend-trial <slug> <days> | suspend <slug> | activate <slug>');
  }
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
