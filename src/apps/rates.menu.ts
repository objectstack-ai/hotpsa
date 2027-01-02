// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { NavigationItemInput } from '@objectstack/spec/ui';

/** The menu group Rates. */
export const RatesMenu: NavigationItemInput = {
  id: 'group_rates', type: 'group', label: 'Rates', icon: 'badge-dollar-sign', expanded: false,
  children: [
    { id: 'nav_rate_cards', type: 'object', objectName: 'psa_rate_card', label: 'Rate Cards', icon: 'badge-dollar-sign' },
    { id: 'nav_rate_changes', type: 'object', objectName: 'psa_rate_change', label: 'Rate Changes', icon: 'receipt', requiresObject: 'psa_rate_change' },
  ],
};
