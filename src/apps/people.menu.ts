// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import type { NavigationItemInput } from '@objectstack/spec/ui';

/** The menu group People. */
export const PeopleMenu: NavigationItemInput = {
  id: 'group_people', type: 'group', label: 'People', icon: 'users', expanded: false,
  children: [
    { id: 'nav_people', type: 'object', objectName: 'psa_person', label: 'People', icon: 'user' },
  ],
};
