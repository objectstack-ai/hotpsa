// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import { defineView } from '@objectstack/spec/ui';

/** Customers. */
export const CustomerViews = defineView({
  list: {
    type: 'grid',
    name: 'all_customers',
    label: 'All Customers',
    data: { provider: 'object', object: 'psa_customer' },
    columns: [
      { field: 'name', width: 260, link: true, pinned: 'left' },
      { field: 'status', width: 120 },
      { field: 'industry', width: 180 },
      { field: 'website', width: 220 },
      { field: 'owner_id', width: 160 },
    ],
    sort: [{ field: 'name', order: 'asc' }],
    pagination: { pageSize: 50 },
  },
});
