import { HttpError } from '@/lib/api';
import type { Db } from '@/lib/db';

/** The company's default pipeline with its stages in order. */
export async function defaultPipeline(db: Db, organizationId: string) {
  const pipeline = await db.pipeline.findFirst({
    where: { organizationId },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    include: { stages: { orderBy: { sortOrder: 'asc' } } },
  });
  if (!pipeline || !pipeline.stages.length) throw new HttpError(500, 'No pipeline is set up. Add one in Settings.');
  return pipeline;
}

/** A stage of this company, or a 400 if the id is unknown. */
export async function stageById(db: Db, organizationId: string, stageId: string) {
  const stage = await db.pipelineStage.findFirst({ where: { id: stageId, organizationId } });
  if (!stage) throw new HttpError(400, 'Unknown stage.');
  return stage;
}
