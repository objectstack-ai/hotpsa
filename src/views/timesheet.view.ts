// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { defineView } from '@objectstack/spec/ui';

/**
 * Timesheets: all, mine, this week (bulk submit), and the ones waiting for my approval.
 */
export const TimesheetViews = defineView({
  list: {
    type: 'grid',
    name: 'all_timesheets',
    label: 'All Timesheets',
    userActions: { editInline: true },
    data: { provider: 'object', object: 'psa_timesheet' },
    columns: [
      { field: 'name', width: 280, link: true, pinned: 'left' },
      { field: 'owner_id', width: 160 },
      { field: 'psa_project', width: 220 },
      { field: 'period_start', width: 120, sortable: true },
      { field: 'period_end', width: 120 },
      { field: 'status', width: 110 },
      { field: 'total_hours', width: 110, align: 'right', summary: 'sum' },
    ],
    sort: [{ field: 'period_start', order: 'desc' }],
    pagination: { pageSize: 50 },
  },

  listViews: {
    my_timesheets: {
      name: 'my_timesheets',
      type: 'grid',
      label: 'My Timesheets',
      userActions: { editInline: true },
      data: { provider: 'object', object: 'psa_timesheet' },
      columns: ['name', 'psa_project', 'period_start', 'period_end', 'status', 'total_hours'],
      filter: [
        { field: 'owner_id', operator: 'equals', value: '{current_user_id}' },
      ],
      sort: [{ field: 'period_start', order: 'desc' }],
    },

    my_week_timesheets: {
      name: 'my_week_timesheets',
      type: 'grid',
      label: 'This Week\'s Timesheets',
      userActions: { editInline: true },
      data: { provider: 'object', object: 'psa_timesheet' },
      columns: ['name', 'psa_project', 'period_start', 'period_end', 'status', 'total_hours', 'approver'],
      filter: [
        { field: 'owner_id', operator: 'equals', value: '{current_user_id}' },
        { field: 'period_start', operator: 'less_than_or_equal', value: '{current_week_end}' },
        { field: 'period_end', operator: 'greater_than_or_equal', value: '{current_week_start}' },
      ],
      sort: [{ field: 'name', order: 'asc' }],
      selection: { type: 'multiple' },
      bulkActionDefs: [
        {
          name: 'submit_week',
          label: 'Submit',
          icon: 'send',
          variant: 'primary',
          operation: 'update',
          patch: { status: 'submitted' },
          confirmText: 'Submit {{count}} timesheet(s) for approval? Each goes to its project manager, and a project manager\'s own to the project directors.',
        },
      ],
    },

    timesheets_to_approve: {
      name: 'timesheets_to_approve',
      type: 'grid',
      label: 'Timesheets to Approve',
      userActions: { editInline: true },
      data: { provider: 'object', object: 'psa_timesheet' },
      columns: ['name', 'owner_id', 'psa_project', 'period_start', 'period_end', 'total_hours', 'status'],
      filter: [
        { field: 'approver', operator: 'equals', value: '{current_user_id}' },
        { field: 'owner_id', operator: 'not_equals', value: '{current_user_id}' },
        { field: 'status', operator: 'equals', value: 'submitted' },
      ],
      sort: [{ field: 'period_start', order: 'asc' }],
      emptyState: {
        title: 'Nothing waiting for your approval here',
        message: 'Some approvals appear only in your Inbox under My Work. Look there too.',
      },
    },
  },
});
