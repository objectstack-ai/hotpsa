// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { P } from '@objectstack/spec';
import { definePage } from '@objectstack/spec/ui';

/**
 * Project Margins as an administrator without a position opens it: the same rows, with the reason why they show no money and the step that
 * opens it. The menu shows it in place of the list, which has no room for a sentence above its rows.
 */
export const ProjectMarginsClosedPage = definePage({
  name: 'project_margins_closed',
  label: 'Project Margins',
  type: 'app',
  template: 'default',
  regions: [
    {
      name: 'main',
      width: 'full',
      components: [
        {
          type: 'alert',
          visibleWhen: P`!current_user.hasCapability('psa.see_project_cost')`,
          properties: {
            severity: 'info',
            title: 'Cost and margin are closed to you',
            description: 'An administrator sees no money without a position that opens it. Give yourself the position Project Accountant in Setup, and you see prices, cost and margins.',
          },
        },
        { type: 'list-view', dataSource: { object: 'psa_project_cost', view: 'project_margins' }, properties: {} },
      ],
    },
  ],
});
