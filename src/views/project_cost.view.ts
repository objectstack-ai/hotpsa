// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { defineView } from '@objectstack/spec/ui';

/** What the projects cost, and their margin: of those whose cost the reader sees. */
export const ProjectCostViews = defineView({
  list: {
    type: 'grid',
    name: 'project_margins',
    label: 'Project Margins',
    data: { provider: 'object', object: 'psa_project_cost' },
    columns: [
      { field: 'name', label: 'Project', width: 280, link: true, pinned: 'left' },
      { field: 'project_manager', width: 180 },
      { field: 'cost_incomplete', width: 150, align: 'center' },
      { field: 'actual_labor_cost', width: 160, align: 'right' },
      { field: 'gross_margin', width: 160, align: 'right' },
      { field: 'gross_margin_percent', width: 140, align: 'right' },
    ],
    sort: [{ field: 'name', order: 'asc' }],
    pagination: { pageSize: 50 },
    emptyState: {
      title: 'No project whose cost you see',
      message: 'A project accountant decides who sees cost and margin: project managers then see those of the projects they manage, and project directors all.',
    },
  },
});
