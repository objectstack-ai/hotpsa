// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { defineView } from '@objectstack/spec/ui';

/** Everybody who works in the company. */
export const PersonViews = defineView({
  list: {
    type: 'grid',
    name: 'all_people',
    label: 'All People',
    data: { provider: 'object', object: 'psa_person' },
    columns: [
      { field: 'name', width: 240, link: true, pinned: 'left' },
      { field: 'usual_job', width: 200 },
      { field: 'weekly_hours', width: 140, align: 'right' },
      { field: 'active', width: 100, align: 'center' },
      { field: 'sees_cost', width: 120, align: 'center' },
    ],
    sort: [{ field: 'name', order: 'asc' }],
    pagination: { pageSize: 50 },
    emptyState: {
      title: 'Nobody here yet',
      message: 'A project director or a project accountant adds each person with the account they sign in with.',
    },
  },
});
