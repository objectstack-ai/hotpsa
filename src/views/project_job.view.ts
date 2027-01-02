// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { defineView } from '@objectstack/spec/ui';

/** What is wrong with the estimate of a job. *Not Estimated* and *No Forecast* warn nobody (rule 14 of `docs/phases/02/design.md`). */
const TO_UPDATE = { field: 'estimate_mark', operator: 'in' as const, value: ['missing', 'used_up', 'out_of_date'] };
const toUpdate = {
  type: 'grid' as const,
  data: { provider: 'object' as const, object: 'psa_project_job' },
  columns: [
    { field: 'name', width: 220, link: true, pinned: 'left' as const },
    { field: 'psa_project', width: 240 },
    { field: 'estimate_mark', width: 160 },
    { field: 'hours_left', width: 120, align: 'right' as const },
    { field: 'expected_hours', width: 150, align: 'right' as const },
    { field: 'estimated_on', width: 140 },
    { field: 'approved_hours', width: 140, align: 'right' as const },
    { field: 'submitted_hours', width: 140, align: 'right' as const },
    { field: 'budget_hours', width: 130, align: 'right' as const },
  ],
  grouping: { fields: [{ field: 'psa_project', order: 'asc' as const, collapsed: false }] },
  sort: [{ field: 'name', order: 'asc' as const }],
  pagination: { pageSize: 50 },
  emptyState: { title: 'Every estimate holds', message: 'A job stands here when more hours are done than were expected, when its estimate is old, or when a job on a fixed fee has neither budget hours nor an estimate.' },
};

/** The jobs of all projects, grouped by project, and those whose hours left somebody has to enter again. */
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
      { field: 'hours_left', width: 120, align: 'right' },
      { field: 'estimate_mark', width: 150 },
      { field: 'approved_hours', width: 140, align: 'right' },
      { field: 'submitted_hours', width: 140, align: 'right' },
      { field: 'not_submitted_hours', width: 170, align: 'right' },
      { field: 'approved_amount', width: 160, align: 'right' },
      { field: 'submitted_amount', width: 160, align: 'right' },
      { field: 'amount_left', width: 150, align: 'right' },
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

  listViews: {
    estimates_to_update: {
      ...toUpdate,
      name: 'estimates_to_update',
      label: 'Estimates to Update',
      filter: [TO_UPDATE, { field: 'project_manager', operator: 'equals', value: '{current_user_id}' }],
    },
    all_estimates_to_update: {
      ...toUpdate,
      name: 'all_estimates_to_update',
      label: 'All Estimates to Update',
      filter: [TO_UPDATE],
    },
  },
});
