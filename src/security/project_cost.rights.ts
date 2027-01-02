// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { READ } from './_levels.js';

/** What each of the sets may do with the cost of projects and of their jobs. Nobody writes it, but for the cost of an hour for the budget, which Finance keeps. A team member has no right to it at all. */
export const PROJECT_COST_RIGHTS = {
  member: {},
  manager: {
    psa_project_cost: { ...READ, readScope: 'own' as const },
    psa_job_cost: READ,
  },
  lead: {
    psa_project_cost: { ...READ, readScope: 'own' as const },
    psa_job_cost: READ,
  },
  finance: {
    psa_project_cost: { ...READ, viewAllRecords: true },
    psa_job_cost: { ...READ, allowEdit: true },
  },
};
