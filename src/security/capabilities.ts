// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { defineCapability } from '@objectstack/spec';

/**
 * Who sees money. Each money field asks for one of these on the object itself, so that it is closed to whoever holds no
 * position of HotPSA, on every way to the record. The permission sets hand them out in `permission-sets.ts`.
 */
export const SeePrice = defineCapability({
  name: 'psa.see_price',
  label: 'See Prices',
  description: 'See what the customer pays: bill rates, amounts to bill and contract values.',
  scope: 'org',
});
export const SeeCost = defineCapability({
  name: 'psa.see_cost',
  label: 'See Cost',
  description: 'See what people cost, and the margin of projects.',
  scope: 'org',
});
