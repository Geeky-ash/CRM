import { StageKind } from '@prisma/client';
import { z } from 'zod';
import { clientIp, HttpError, notFound, ok, parseBody, route } from '@/lib/api';
import { audit } from '@/lib/audit';
import { requirePermission } from '@/lib/auth';

type Ctx = { params: Promise<{ id: string }> };

const Body = z.object({
  stages: z
    .array(
      z.object({
        id: z.string().uuid().optional(),
        name: z.string().trim().min(1).max(60),
        kind: z.enum(StageKind),
        probability: z.coerce.number().int().min(0).max(100),
      })
    )
    .min(3)
    .max(20),
});

/**
 * Replaces the stage list of a pipeline, in the given order. Stages left out are deleted, which is
 * refused while they still hold records. Needs at least one open, one won and one lost stage.
 */
export const PUT = route<Ctx>(async (request, { params }) => {
  const auth = await requirePermission('settings.manage');
  const { db, org } = auth;
  const { id } = await params;
  const { stages } = await parseBody(request, Body);

  for (const kind of ['OPEN', 'WON', 'LOST'] as const) {
    if (!stages.some((s) => s.kind === kind)) throw new HttpError(400, `Add at least one ${kind.toLowerCase()} stage.`);
  }
  const names = stages.map((s) => s.name.toLowerCase());
  if (new Set(names).size !== names.length) throw new HttpError(400, 'Stage names must be different.');

  const pipeline = await db.pipeline.findUnique({ where: { id }, include: { stages: { include: { _count: { select: { leads: true } } } } } });
  if (!pipeline) throw notFound('Pipeline');

  const keptIds = new Set(stages.flatMap((s) => (s.id ? [s.id] : [])));
  for (const s of stages) {
    if (s.id && !pipeline.stages.some((p) => p.id === s.id)) throw new HttpError(400, 'A stage does not belong to this pipeline.');
  }
  const removed = pipeline.stages.filter((s) => !keptIds.has(s.id));
  const inUse = removed.find((s) => s._count.leads > 0);
  if (inUse) throw new HttpError(409, `“${inUse.name}” still has ${inUse._count.leads} records. Move them to another stage first.`);

  await db.$transaction(async (tx) => {
    await tx.pipelineStage.deleteMany({ where: { id: { in: removed.map((s) => s.id) } } });
    for (const [i, s] of stages.entries()) {
      const data = { name: s.name, kind: s.kind, probability: s.probability, sortOrder: i };
      if (s.id) await tx.pipelineStage.update({ where: { id: s.id }, data });
      else await tx.pipelineStage.create({ data: { ...data, organizationId: org.id, pipelineId: id } });
    }
    await audit(tx, { organizationId: org.id, actorId: auth.user.id, action: 'UPDATE', entity: 'Pipeline', entityId: id, summary: `Updated stages of ${pipeline.name}`, ip: clientIp(request) });
  });

  return ok(await db.pipelineStage.findMany({ where: { pipelineId: id }, orderBy: { sortOrder: 'asc' } }));
});
