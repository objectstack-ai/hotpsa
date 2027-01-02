// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { defineView } from '@objectstack/spec/ui';

/** What people cost, and from which day on. */
export const PersonCostViews = defineView({
  list: {
    type: 'grid',
    name: 'all_person_costs',
    label: 'Cost of People',
    data: { provider: 'object', object: 'psa_person_cost' },
    columns: [
      { field: 'valid_from', width: 160, link: true, pinned: 'left' },
      { field: 'person', width: 240 },
      { field: 'cost_rate', width: 180, align: 'right' },
    ],
    grouping: { fields: [{ field: 'person', order: 'asc', collapsed: false }] },
    sort: [{ field: 'valid_from', order: 'desc' }],
    pagination: { pageSize: 100 },
    emptyState: {
      title: 'Nobody has a cost of their own yet',
      message: 'Until somebody has one, their hours take the usual cost of the job, from the rate card.',
    },
  },
});
