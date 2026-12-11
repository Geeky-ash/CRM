import { Prisma } from '@prisma/client';
import { addDays, dateOnly, localDateString } from '@/lib/dates';
import type { Db } from '@/lib/db';
import { getSetting } from '@/lib/settings';
import { splitByPercent } from '@/lib/tax';

export interface NewProject {
  clientId: string;
  title: string;
  managerId?: string | null;
  budget?: string;
  scopeSummary?: string;
  techStack?: string[];
  startDate?: string;
  targetDate?: string;
  /** Create milestones from the company's split setting (only when there is a budget). */
  withMilestones?: boolean;
}

/**
 * Creates a project with its two chat rooms (internal and client-visible) and, optionally,
 * milestones that split the budget by the company's `project.milestoneSplit` setting.
 */
export async function createProject(tx: Db, org: { id: string; timezone: string }, input: NewProject, creatorId: string) {
  const start = input.startDate ? dateOnly(input.startDate) : dateOnly(localDateString(new Date(), org.timezone));
  const days = await getSetting(tx, org.id, 'project.defaultDurationDays');
  const target = input.targetDate ? dateOnly(input.targetDate) : addDays(start, Number(days) || 60);
  const budget = new Prisma.Decimal(input.budget || 0);

  const project = await tx.project.create({
    data: {
      organizationId: org.id,
      clientId: input.clientId,
      title: input.title,
      managerId: input.managerId ?? null,
      budget,
      scopeSummary: input.scopeSummary,
      techStack: input.techStack ?? [],
      startDate: start,
      targetDate: target,
      status: 'PLANNING',
    },
  });

  if (input.withMilestones && budget.gt(0)) {
    const split = (await getSetting(tx, org.id, 'project.milestoneSplit')) as readonly { title: string; percent: number }[];
    const parts = splitByPercent(budget, split.map((s) => s.percent));
    const span = (target.getTime() - start.getTime()) / split.length;
    await tx.milestone.createMany({
      data: split.map((s, i) => ({
        organizationId: org.id,
        projectId: project.id,
        title: s.title,
        amount: parts[i],
        sortOrder: i,
        dueDate: dateOnly(new Date(start.getTime() + span * (i + 1)).toISOString().slice(0, 10)),
      })),
    });
  }

  const members = [...new Set([creatorId, input.managerId].filter((v): v is string => Boolean(v)))];
  for (const kind of ['PROJECT_INTERNAL', 'PROJECT_CLIENT'] as const) {
    await tx.chatChannel.create({
      data: {
        organizationId: org.id,
        kind,
        projectId: project.id,
        name: `${input.title}${kind === 'PROJECT_CLIENT' ? ' (with client)' : ''}`,
        members: { create: members.map((userId) => ({ organizationId: org.id, userId })) },
      },
    });
  }
  return project;
}

/** Adds a person to a project's rooms (the client room only for client-visible members). */
export async function addToProjectRooms(tx: Db, organizationId: string, projectId: string, userId: string, kinds: ('PROJECT_INTERNAL' | 'PROJECT_CLIENT')[]) {
  const rooms = await tx.chatChannel.findMany({ where: { organizationId, projectId, kind: { in: kinds } }, select: { id: true } });
  for (const r of rooms) {
    await tx.channelMember.upsert({
      where: { channelId_userId: { channelId: r.id, userId } },
      create: { organizationId, channelId: r.id, userId },
      update: {},
    });
  }
}
