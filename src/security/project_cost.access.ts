// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

/**
 * Which of the records shared with them a position reads (`src/sharing/project_cost.sharing.ts`). Each read asks anew, so whoever loses the
 * position, the project, *Sees Cost* or *Active* reads nothing from then on.
 *
 * `psa_cost_readers` is answered by `psa_person`: the organization of the caller's own row there, while it is active and carries the mark. So
 * nobody without the mark matches any record.
 */
const MARKED = 'organization_id in current_user.psa_cost_readers';

export const PROJECT_COST_ACCESS = {
  /** Also somebody who was a project director until now, and still has the shares of one. */
  manager: [{ name: 'project_cost_managed', object: 'psa_project_cost', operation: 'select' as const, using: `project_manager == current_user.id && ${MARKED}` }],
  lead: [{ name: 'project_cost_directed', object: 'psa_project_cost', operation: 'select' as const, using: MARKED }],
  finance: [{ name: 'project_cost_kept', object: 'psa_project_cost', operation: 'select' as const, using: '1 == 1' }],
};
