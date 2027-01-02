// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { defineView } from '@objectstack/spec/ui';

/** Each run of Correct Rate, the last one first. */
export const RateChangeViews = defineView({
  list: {
    type: 'grid',
    name: 'all_rate_changes',
    label: 'Rate Changes',
    data: { provider: 'object', object: 'psa_rate_change' },
    columns: [
      { field: 'name', label: 'Job', width: 200, link: true, pinned: 'left' },
      { field: 'psa_project', width: 220 },
      { field: 'created_at', label: 'When', width: 170 },
      { field: 'rate_before', width: 130, align: 'right' },
      { field: 'rate_after', width: 130, align: 'right' },
      { field: 'hours', width: 100, align: 'right' },
      { field: 'entries', width: 120, align: 'right' },
      { field: 'from_day', width: 120 },
      { field: 'reason', width: 260 },
      { field: 'changed_by', width: 180 },
    ],
    sort: [{ field: 'created_at', order: 'desc' }],
    pagination: { pageSize: 50 },
    emptyState: {
      title: 'No price was put right yet',
      message: 'When the bill rate of a job was typed wrongly, open the job and choose Correct Rate.',
    },
  },
});
