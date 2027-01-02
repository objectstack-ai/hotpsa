// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook } from '@objectstack/spec/data';
import { followStaffing } from '../logic/weeks_follow.js';

/**
 * Who is put on a job finds it in My Week at once, and who is taken off one no longer does where they have no hours. As the system, since nobody
 * writes what a week says.
 *
 * ⛔ After `project_team_sync`, which writes the project. The user row of the person comes last, in the order that `person_week.hook.ts` names.
 */
const projectMemberWeek: Hook = {
  name: 'project_member_week',
  object: 'psa_project_member',
  events: ['afterInsert', 'afterUpdate', 'afterDelete', 'afterRestore'],
  priority: 210,
  runAs: 'system',
  description: 'Keep the rows of My Week in step with the jobs that a person is on.',
  handler: followStaffing,
  capabilities: ['api.read', 'api.write'],
};

export default projectMemberWeek;
