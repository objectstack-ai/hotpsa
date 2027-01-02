// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { P } from '@objectstack/spec';
import type { NavigationItemInput } from '@objectstack/spec/ui';

/** The menu group People. */
export const PeopleMenu: NavigationItemInput = {
  id: 'group_people', type: 'group', label: 'People', icon: 'users', expanded: false,
  children: [
    { id: 'nav_people', type: 'object', objectName: 'psa_person', label: 'People', icon: 'user' },
    // As in `projects.menu.ts`, an administrator to whom cost is closed opens a page that says why.
    { id: 'nav_person_costs', type: 'object', objectName: 'psa_person_cost', label: 'Cost of People', icon: 'hand-coins', requiresObject: 'psa_person_cost', visible: P`current_user.hasCapability('psa.see_people_cost')` },
    { id: 'nav_person_costs_closed', type: 'page', pageName: 'person_costs_closed', label: 'Cost of People', icon: 'hand-coins', requiresObject: 'psa_person_cost', visible: P`current_user.hasCapability('setup.write') && !current_user.hasCapability('psa.see_people_cost')` },
  ],
};
