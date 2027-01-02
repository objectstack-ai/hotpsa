// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook } from '@objectstack/spec/data';
import { checkStaffedJob } from '../logic/project_member_job.js';

/**
 * Who is put on a job is somebody known, and the job is one of the same project. As the system: a project manager reads the name of a person
 * and not whose account it is.
 */
const projectMemberJob: Hook = {
  name: 'project_member_job',
  object: 'psa_project_member',
  events: ['beforeInsert', 'beforeUpdate'],
  // After `project_staffing_turn`, which holds the project.
  priority: 90,
  runAs: 'system',
  refusals: {
    VALIDATION_FAILED: {
      message: 'This job belongs to another project. Choose a job of this project.',
      status: 400,
      reasons: {
        inactive: { message: 'This job is no longer active, so nobody is put on it any more. Choose another job.' },
        not_in_people: { message: 'This person is not in People yet, so they cannot be put on a job. Ask a project director or a project accountant to add them there first.' },
      },
    },
  },
  description: 'Put somebody only on a job of the same project, and only once they are in People.',
  handler: checkStaffedJob,
  capabilities: ['api.read'],
};

export default projectMemberJob;
