// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { defineView } from '@objectstack/spec/ui';

/**
 * Time entries: all, my current week, and all of mine.
 */
export const TimeEntryViews = defineView({
  list: {
    type: 'grid',
    name: 'all_time_entries',
    label: 'All Time Entries',
    userActions: { editInline: true },
    data: { provider: 'object', object: 'psa_time_entry' },
    columns: [
      { field: 'entry_date', width: 120, link: true, pinned: 'left' },
      { field: 'owner_id', width: 160 },
      { field: 'psa_project', width: 220 },
      { field: 'psa_project_job', width: 180 },
      { field: 'hours', width: 100, align: 'right', summary: 'sum' },
      { field: 'is_billable', width: 100, align: 'center' },
      { field: 'psa_timesheet', width: 280 },
      { field: 'notes', width: 300 },
    ],
    sort: [{ field: 'entry_date', order: 'desc' }],
    pagination: { pageSize: 50 },
  },

  listViews: {
    my_week_time: {
      name: 'my_week_time',
      type: 'grid',
      label: 'This Week',
      userActions: { editInline: true },
      data: { provider: 'object', object: 'psa_time_entry' },
      columns: [
        { field: 'entry_date', width: 130, link: true, pinned: 'left' },
        { field: 'psa_project', width: 220 },
        { field: 'psa_project_job', width: 180 },
        { field: 'hours', width: 100, align: 'right', summary: 'sum' },
        { field: 'not_billable', width: 110, align: 'center' },
        { field: 'is_billable', width: 100, align: 'center' },
        { field: 'notes', width: 300 },
      ],
      filter: [
        { field: 'owner_id', operator: 'equals', value: '{current_user_id}' },
        { field: 'entry_date', operator: 'greater_than_or_equal', value: '{current_week_start}' },
        { field: 'entry_date', operator: 'less_than_or_equal', value: '{current_week_end}' },
      ],
      grouping: { fields: [{ field: 'psa_project', order: 'asc', collapsed: false }] },
      sort: [{ field: 'entry_date', order: 'asc' }],
      pagination: { pageSize: 100 },
    },

    my_time_entries: {
      name: 'my_time_entries',
      type: 'grid',
      label: 'My Time Entries',
      userActions: { editInline: true },
      data: { provider: 'object', object: 'psa_time_entry' },
      columns: [
        { field: 'entry_date', width: 130, link: true, pinned: 'left' },
        { field: 'psa_project', width: 220 },
        { field: 'psa_project_job', width: 180 },
        { field: 'hours', width: 100, align: 'right', summary: 'sum' },
        { field: 'not_billable', width: 110, align: 'center' },
        { field: 'is_billable', width: 100, align: 'center' },
        { field: 'notes', width: 300 },
      ],
      filter: [
        { field: 'owner_id', operator: 'equals', value: '{current_user_id}' },
      ],
      grouping: { fields: [{ field: 'psa_timesheet', order: 'desc', orderBy: 'entry_date', collapsed: false }] },
      sort: [{ field: 'entry_date', order: 'desc' }],
      pagination: { pageSize: 100 },
    },
  },
});
