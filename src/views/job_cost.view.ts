// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { defineView } from '@objectstack/spec/ui';

/** What the jobs of the projects cost: of those whose cost the reader sees. */
export const JobCostViews = defineView({
  list: {
    type: 'grid',
    name: 'all_job_costs',
    label: 'All Job Costs',
    data: { provider: 'object', object: 'psa_job_cost' },
    columns: [
      { field: 'name', label: 'Job', width: 220, link: true, pinned: 'left' },
      { field: 'project_cost', label: 'Project', width: 260 },
      { field: 'budget_cost_rate', width: 220, align: 'right' },
    ],
    sort: [{ field: 'name', order: 'asc' }],
    pagination: { pageSize: 50 },
  },
});
