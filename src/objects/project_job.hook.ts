// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook } from '@objectstack/spec/data';
import { clearJob, followJob, keepJobCostPlace, keepJobTerms } from '../logic/project_job.js';

/**
 * A job on a project (`project_job.object.ts`). As the system: who may edit the project need not be able to read the usual cost.
 *
 * ⛔ It holds the project, in the order that `time_entry_turn.hook.ts` names. The job itself and its record of cost come after that.
 */
const projectJobTerms: Hook = {
  name: 'project_job_terms',
  object: 'psa_project_job',
  events: ['beforeInsert', 'beforeUpdate', 'beforeRestore'],
  priority: 100,
  runAs: 'system',
  refusals: {
    VALIDATION_FAILED: {
      message: 'The project and the rate card of a job cannot be changed. Make this job inactive, and add another one.',
      status: 400,
      reasons: { inactive: { message: 'This rate card is no longer active, so it cannot be added to a project. Choose another one.' } },
    },
    DUPLICATE_VALUE: { message: 'This project already has a job called "{{job}}". Give this one another name.', status: 409, params: ['job'] },
  },
  description: 'Take the name and the price from the rate card, and keep the budget hours of the day on which the project was confirmed.',
  handler: keepJobTerms,
  capabilities: ['api.read', 'api.write'],
};

const projectJobFollow: Hook = {
  name: 'project_job_follow',
  object: 'psa_project_job',
  events: ['afterInsert', 'afterUpdate', 'afterRestore'],
  priority: 100,
  runAs: 'system',
  description: 'Give a job its record of cost, under the same name.',
  handler: followJob,
  capabilities: ['api.read', 'api.write'],
};

const projectJobDeleted: Hook = {
  name: 'project_job_deleted',
  object: 'psa_project_job',
  events: ['beforeDelete'],
  priority: 100,
  runAs: 'system',
  description: 'Delete the record of cost together with its job, which whoever deletes the job may not do.',
  handler: clearJob,
  capabilities: ['api.read', 'api.write'],
};

const jobCostPlace: Hook = {
  name: 'job_cost_place',
  object: 'psa_job_cost',
  events: ['beforeUpdate'],
  priority: 100,
  refusals: { VALIDATION_FAILED: { message: 'The cost of a job stays with the project of the job.', status: 400 } },
  description: 'Keep the cost of a job under the project on which the job is.',
  handler: keepJobCostPlace,
  capabilities: [],
};

export default [projectJobTerms, projectJobFollow, projectJobDeleted, jobCostPlace];
