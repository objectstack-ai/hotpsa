// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { P } from '@objectstack/spec';
import { definePage } from '@objectstack/spec/ui';

/** All Expenses as an administrator without a position opens it: the same rows without their amounts, with the reason and the step that opens them. */
export const ExpensesClosedPage = definePage({
  name: 'expenses_closed',
  label: 'All Expenses',
  type: 'app',
  template: 'default',
  regions: [
    {
      name: 'main',
      width: 'full',
      components: [
        {
          type: 'alert',
          visibleWhen: P`!current_user.hasCapability('psa.see_expenses')`,
          properties: {
            severity: 'info',
            title: 'The amounts of expenses are closed to you',
            description: 'An administrator sees no money without a position that opens it, and cannot enter an expense. Give yourself one of the four positions in Setup: each opens the amounts.',
          },
        },
        { type: 'list-view', dataSource: { object: 'psa_expense', view: 'all_expenses' }, properties: {} },
      ],
    },
  ],
});
