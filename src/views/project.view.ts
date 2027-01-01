// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import { defineView } from '@objectstack/spec/ui';

/**
 * Project lists: all, the ones I manage, and the active ones.
 */
export const ProjectViews = defineView({
  list: {
    type: 'grid',
    name: 'all_projects',
    label: 'All Projects',
    userActions: { editInline: true },
    data: { provider: 'object', object: 'psa_project' },
    columns: [
      { field: 'project_number', width: 120 },
      { field: 'name', width: 260, link: true, pinned: 'left' },
      { field: 'psa_customer', width: 200 },
      { field: 'kind', width: 110 },
      { field: 'status', width: 120 },
      { field: 'project_manager', width: 160 },
      { field: 'planned_end', width: 120, sortable: true },
      { field: 'actual_labor_cost', width: 140, align: 'right' },
    ],
    sort: [{ field: 'project_number', order: 'desc' }],
    pagination: { pageSize: 50 },
  },

  listViews: {
    my_projects: {
      name: 'my_projects',
      type: 'grid',
      label: 'My Projects',
      userActions: { editInline: true },
      data: { provider: 'object', object: 'psa_project' },
      columns: ['name', 'psa_customer', 'kind', 'status', 'planned_end', 'planned_revenue', 'actual_labor_cost'],
      filter: [
        { field: 'project_manager', operator: 'equals', value: '{current_user_id}' },
      ],
      sort: [{ field: 'planned_end', order: 'asc' }],
    },

    active_projects: {
      name: 'active_projects',
      type: 'grid',
      label: 'Active Projects',
      userActions: { editInline: true },
      data: { provider: 'object', object: 'psa_project' },
      columns: ['name', 'psa_customer', 'project_manager', 'planned_end', 'planned_revenue', 'actual_labor_cost'],
      filter: [
        { field: 'status', operator: 'equals', value: 'active' },
      ],
      sort: [{ field: 'planned_end', order: 'asc' }],
    },
  },
});
