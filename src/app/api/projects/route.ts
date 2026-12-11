import { HttpError, ok, parseBody, route } from '@/lib/api';
import { requireModuleApi } from '@/lib/auth';
import { isAssignableMember } from '@/lib/leads/assign';
import { notify } from '@/lib/notify';
import { logAudit } from '@/lib/page';
import { ProjectSchema } from '@/lib/project-schemas';
import { createProject } from '@/lib/projects';

export const POST = route(async (request) => {
  const auth = await requireModuleApi('/projects', 'projects.manage');
  const { db, org, user } = auth;
  const input = await parseBody(request, ProjectSchema);
  if (!(await db.client.findFirst({ where: { id: input.clientId } }))) throw new HttpError(400, `Unknown ${org.terms.client.one.toLowerCase()}.`);
  if (input.managerId && !(await isAssignableMember(db, org.id, input.managerId))) throw new HttpError(400, 'That person cannot manage work.');
  const project = await db.$transaction(async (tx) => {
    const p = await createProject(tx, org, { ...input, budget: input.budget }, user.id);
    if (input.managerId && input.managerId !== user.id) {
      await notify(tx, org.id, [input.managerId], { title: `New ${org.terms.project.one.toLowerCase()}`, body: `You manage ${p.title}.`, link: `/projects/${p.id}` });
    }
    await logAudit(tx, auth, request, { action: 'CREATE', entity: 'Project', entityId: p.id, summary: `Created ${p.title}` });
    return p;
  });
  return ok(project, 201);
});
