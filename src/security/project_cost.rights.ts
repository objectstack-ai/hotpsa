// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { READ } from './_levels.js';

/** What each of the sets may do with the cost of projects. Nobody writes it. A team member has no right to it at all. */
export const PROJECT_COST_RIGHTS = {
  member: {},
  manager: {
    psa_project_cost: { ...READ, readScope: 'own' as const },
  },
  lead: {
    psa_project_cost: { ...READ, readScope: 'own' as const },
  },
  finance: {
    psa_project_cost: { ...READ, viewAllRecords: true },
  },
};
