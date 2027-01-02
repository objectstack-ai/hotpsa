// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook } from '@objectstack/spec/data';
import { followHoursLeft, followProject, followUsualCost, keepCostLeft, keepEstimate, pointToJobCost, takeJobAnew } from '../logic/job_estimate.js';

/**
 * The hours left of a job (rules 13 to 17 of `docs/phases/02/design.md`). All as the system: who books an hour may edit neither the job nor its cost.
 *
 * ⛔ Whoever works out a job or its cost holds the project first, in the order that `time_entry_turn.hook.ts` names.
 */
const projectJobEstimate: Hook = {
  name: 'project_job_estimate',
  object: 'psa_project_job',
  events: ['beforeInsert', 'beforeUpdate'],
  // After `project_job_terms`, which holds the project and takes the price from the rate card.
  priority: 110,
  runAs: 'system',
  refusals: {
    RECORD_LOCKED: { message: 'This project is completed, closed or cancelled, so no hours are left on its jobs. Open a completed project again to enter some.', status: 409 },
    VALIDATION_FAILED: {
      message: 'Jobs are changed one at a time, because each has its own hours left.',
      status: 400,
      reasons: { below_zero: { message: 'Hours left cannot be below zero. Enter 0 if nothing is left.' } },
    },
  },
  description: 'Keep the estimate that is entered with the hours done at that moment, and work out what is left and what the estimate says.',
  handler: keepEstimate,
  capabilities: ['api.read', 'api.write'],
};

const projectEstimates: Hook = {
  name: 'project_estimates',
  object: 'psa_project',
  events: ['afterUpdate'],
  priority: 160,
  runAs: 'system',
  description: 'Work out the jobs again when their project is over, is opened again, is billed in another way or gets another manager.',
  handler: followProject,
  capabilities: ['api.read', 'api.write'],
};

const projectJobRestored: Hook = {
  name: 'project_job_restored',
  object: 'psa_project_job',
  events: ['afterRestore'],
  // After `project_job_follow`, which gives the job its record of cost.
  priority: 110,
  runAs: 'system',
  description: 'Work out a restored job for its project as that is now.',
  handler: takeJobAnew,
  capabilities: ['api.read', 'api.write'],
};

const jobCostLeft: Hook = {
  name: 'job_cost_left',
  object: 'psa_job_cost',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 110,
  runAs: 'system',
  refusals: { VALIDATION_FAILED: { message: 'The costs of jobs are changed one at a time, because each has its own hours left.', status: 400 } },
  description: 'Work out what the hours left of a job will cost.',
  handler: keepCostLeft,
  capabilities: ['api.read', 'api.write'],
};

const projectJobCostLeft: Hook = {
  name: 'project_job_cost_left',
  object: 'psa_project_job',
  events: ['afterUpdate'],
  priority: 110,
  runAs: 'system',
  description: 'Carry new hours left to their cost in the same moment.',
  handler: followHoursLeft,
  capabilities: ['api.read', 'api.write'],
};

const rateCardCostLeft: Hook = {
  name: 'rate_card_cost_left',
  object: 'psa_rate_card',
  events: ['afterUpdate'],
  priority: 110,
  runAs: 'system',
  description: 'Work out the cost left again of the jobs that count with the usual cost.',
  handler: followUsualCost,
  capabilities: ['api.read', 'api.write'],
};

const timeEntryJobCost: Hook = {
  name: 'time_entry_job_cost',
  object: 'psa_time_entry',
  events: ['beforeInsert', 'beforeUpdate', 'afterRestore'],
  // After `time_entry_costing`, which finds the job.
  priority: 120,
  runAs: 'system',
  description: 'Point the hours to the record of cost of their job, which sums them.',
  handler: pointToJobCost,
  capabilities: ['api.read', 'api.write'],
};

export default [projectJobEstimate, projectEstimates, projectJobRestored, jobCostLeft, projectJobCostLeft, rateCardCostLeft, timeEntryJobCost];
