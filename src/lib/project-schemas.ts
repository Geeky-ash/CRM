import { MilestoneStatus, Priority, ProjectHealth, ProjectStatus, TaskStatus } from '@prisma/client';
import { z } from 'zod';
import { optionalDate, optionalId, optionalMoney, optionalText, requiredText, tags } from '@/lib/validators';

export const ProjectSchema = z.object({
  clientId: z.string().uuid('Pick a client'),
  title: requiredText(160, 'Title'),
  managerId: optionalId,
  budget: optionalMoney,
  scopeSummary: optionalText(5000),
  techStack: tags,
  startDate: optionalDate,
  targetDate: optionalDate,
  withMilestones: z.boolean().default(true),
});

export const ProjectUpdateSchema = z.object({
  title: requiredText(160, 'Title').optional(),
  managerId: optionalId,
  budget: optionalMoney,
  scopeSummary: optionalText(5000),
  techStack: tags.optional(),
  startDate: optionalDate,
  targetDate: optionalDate,
  status: z.enum(ProjectStatus).optional(),
  health: z.enum(ProjectHealth).optional(),
});

export const MilestoneSchema = z.object({
  title: requiredText(160, 'Title'),
  amount: optionalMoney,
  dueDate: optionalDate,
});

export const MilestoneUpdateSchema = MilestoneSchema.partial().extend({ status: z.enum(MilestoneStatus).optional() });

export const TaskSchema = z.object({
  title: requiredText(200, 'Title'),
  description: optionalText(5000),
  assignedToId: optionalId,
  priority: z.enum(Priority).default('MEDIUM'),
  dueDate: optionalDate,
  estimatedHours: z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().min(0).max(10_000).optional()),
});

export const TaskUpdateSchema = TaskSchema.partial().extend({
  status: z.enum(TaskStatus).optional(),
  logHours: z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().min(0.1).max(24).optional()),
});
