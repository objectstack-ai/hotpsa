// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { defineView } from '@objectstack/spec/ui';

/**
 * Rate cards.
 */
export const RateCardViews = defineView({
  list: {
    type: 'grid',
    name: 'all_rate_cards',
    label: 'All Rate Cards',
    userActions: { editInline: true },
    data: { provider: 'object', object: 'psa_rate_card' },
    columns: [
      { field: 'name', width: 260, link: true, pinned: 'left' },
      { field: 'bill_rate', width: 150, align: 'right' },
      { field: 'cost_rate', width: 150, align: 'right' },
      { field: 'active', width: 100, align: 'center' },
    ],
    sort: [{ field: 'name', order: 'asc' }],
    pagination: { pageSize: 50 },
  },
});
