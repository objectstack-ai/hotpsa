// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import type { NavigationItemInput } from '@objectstack/spec/ui';

/** The menu group Customers. */
export const CustomersMenu: NavigationItemInput = {
  id: 'group_customers', type: 'group', label: 'Customers', icon: 'building', expanded: true,
  children: [
    { id: 'nav_customers', type: 'object', objectName: 'psa_customer', label: 'Customers', icon: 'building' },
    { id: 'nav_contacts', type: 'object', objectName: 'psa_contact', label: 'Contacts', icon: 'contact' },
  ],
};
