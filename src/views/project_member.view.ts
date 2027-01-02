// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { defineView } from '@objectstack/spec/ui';

/**
 * Staffing, grouped by project, and the rows without a job, who can book no hours.
 */
export const ProjectMemberViews = defineView({
  list: {
    type: 'grid',
    name: 'all_project_members',
    label: 'All Project Members',
    userActions: { editInline: true },
    data: { provider: 'object', object: 'psa_project_member' },
    columns: [
      { field: 'person', width: 180, link: true, pinned: 'left' },
      { field: 'psa_project', width: 240 },
      { field: 'responsibility', width: 160 },
      { field: 'psa_project_job', width: 180 },
      { field: 'allocation_percent', width: 120, align: 'right' },
      { field: 'start_date', width: 120 },
      { field: 'end_date', width: 120 },
    ],
    grouping: { fields: [{ field: 'psa_project', order: 'asc', collapsed: false }] },
    sort: [{ field: 'person_name', order: 'asc' }],
    pagination: { pageSize: 50 },
  },

  listViews: {
    no_rate_card: {
      name: 'no_psa_project_job',
      type: 'grid',
      label: 'Without a Job',
      userActions: { editInline: true },
      data: { provider: 'object', object: 'psa_project_member' },
      columns: [
        { field: 'person', width: 180, link: true, pinned: 'left' },
        { field: 'psa_project', width: 240 },
        { field: 'responsibility', width: 160 },
        { field: 'psa_project_job', width: 180 },
        { field: 'start_date', width: 120 },
        { field: 'end_date', width: 120 },
      ],
      filter: [{ field: 'psa_project_job', operator: 'is_empty' }],
      grouping: { fields: [{ field: 'psa_project', order: 'asc', collapsed: false }] },
      sort: [{ field: 'person_name', order: 'asc' }],
      pagination: { pageSize: 50 },
      emptyState: {
        title: 'Everybody is on a job',
        message: 'This list holds the people who are on a project without a job. They read the project, and cannot book hours on it.',
      },
    },
  },
});
