// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { defineView } from '@objectstack/spec/ui';

/** Who has not submitted everything, and all weeks that were asked for. */
export const PersonWeekViews = defineView({
  list: {
    type: 'grid',
    name: 'all_person_weeks',
    label: 'All Weeks',
    data: { provider: 'object', object: 'psa_person_week' },
    columns: [
      { field: 'name', width: 220, link: true, pinned: 'left' },
      { field: 'week_start', width: 130, sortable: true },
      { field: 'not_submitted', width: 130, align: 'center' },
      { field: 'all_submitted', width: 170, align: 'center' },
      { field: 'nothing_to_book', width: 150, align: 'center' },
      { field: 'nothing_set_by', width: 200 },
    ],
    sort: [{ field: 'week_start', order: 'desc' }, { field: 'name', order: 'asc' }],
    pagination: { pageSize: 50 },
  },

  listViews: {
    my_weeks: {
      name: 'my_weeks',
      type: 'grid',
      label: 'My Weeks',
      data: { provider: 'object', object: 'psa_person_week' },
      columns: [
        { field: 'week_start', width: 130, link: true, sortable: true },
        { field: 'all_submitted', width: 170, align: 'center' },
        { field: 'nothing_to_book', width: 150, align: 'center' },
      ],
      filter: [{ field: 'person', operator: 'equals', value: '{current_user_id}' }],
      sort: [{ field: 'week_start', order: 'desc' }],
      pagination: { pageSize: 50 },
    },

    not_submitted: {
      name: 'not_submitted',
      type: 'grid',
      label: 'Not Submitted',
      data: { provider: 'object', object: 'psa_person_week' },
      columns: [
        { field: 'name', width: 220, link: true, pinned: 'left' },
        { field: 'week_start', width: 130, sortable: true },
        { field: 'missing_in_people', width: 170, align: 'center' },
        { field: 'reminded_at', width: 180 },
      ],
      filter: [{ field: 'not_submitted', operator: 'equals', value: true }],
      sort: [{ field: 'week_start', order: 'desc' }, { field: 'name', order: 'asc' }],
      pagination: { pageSize: 50 },
      emptyState: {
        title: 'Nobody is missing',
        message: 'On Monday at 9, this list takes in everybody on an active project who has not submitted all their hours of the week before.',
      },
    },
  },
});
