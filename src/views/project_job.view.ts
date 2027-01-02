// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { defineView } from '@objectstack/spec/ui';

/** The jobs of all projects, grouped by project. */
export const ProjectJobViews = defineView({
  list: {
    type: 'grid',
    name: 'all_project_jobs',
    label: 'All Jobs',
    userActions: { editInline: true },
    data: { provider: 'object', object: 'psa_project_job' },
    columns: [
      { field: 'name', width: 220, link: true, pinned: 'left' },
      { field: 'psa_project', width: 240 },
      { field: 'budget_hours', width: 130, align: 'right' },
      { field: 'approved_hours', width: 140, align: 'right' },
      { field: 'submitted_hours', width: 140, align: 'right' },
      { field: 'not_submitted_hours', width: 170, align: 'right' },
      { field: 'approved_amount', width: 160, align: 'right' },
      { field: 'submitted_amount', width: 160, align: 'right' },
      { field: 'bill_rate', width: 130, align: 'right' },
      { field: 'is_billable', width: 100, align: 'center' },
      { field: 'original_budget_hours', width: 190, align: 'right' },
      { field: 'active', width: 100, align: 'center' },
    ],
    grouping: { fields: [{ field: 'psa_project', order: 'asc', collapsed: false }] },
    sort: [{ field: 'name', order: 'asc' }],
    pagination: { pageSize: 50 },
    emptyState: {
      title: 'No jobs yet',
      message: 'Open a project and add the jobs that are sold on it, such as architect or consultant. People are put on a job, and book their hours on it.',
    },
  },
});
