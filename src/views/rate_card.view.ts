// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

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
      { field: 'name', width: 220, link: true, pinned: 'left' },
      { field: 'seniority', width: 140 },
      { field: 'unit', width: 110 },
      { field: 'cost_rate', width: 130, align: 'right' },
      { field: 'bill_rate', width: 130, align: 'right' },
      { field: 'is_internal', width: 100, align: 'center' },
      { field: 'effective_from', width: 130 },
      { field: 'effective_to', width: 130 },
    ],
    sort: [{ field: 'name', order: 'asc' }],
    pagination: { pageSize: 50 },
  },
});
