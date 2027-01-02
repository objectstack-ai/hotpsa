// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { P } from '@objectstack/spec';
import { definePage } from '@objectstack/spec/ui';

/** Cost of People as an administrator without the position opens it: the same rows without what an hour costs, with the reason and the step that opens it. */
export const PersonCostsClosedPage = definePage({
  name: 'person_costs_closed',
  label: 'Cost of People',
  type: 'app',
  template: 'default',
  regions: [
    {
      name: 'main',
      width: 'full',
      components: [
        {
          type: 'alert',
          visibleWhen: P`!current_user.hasCapability('psa.see_people_cost')`,
          properties: {
            severity: 'info',
            title: 'What people cost is closed to you',
            description: 'An administrator sees no money without a position that opens it. Give yourself the position Project Accountant in Setup, and you see and enter what people cost.',
          },
        },
        { type: 'list-view', dataSource: { object: 'psa_person_cost', view: 'all_person_costs' }, properties: {} },
      ],
    },
  ],
});
