// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Action } from '@objectstack/spec/ui';
import { P } from '@objectstack/spec';

/** Submit an expense, also one that was rejected: the same write, as the caller, as setting Status. `expense_turn` refuses anybody but its person. */
export const SubmitExpenseAction: Action = {
  name: 'submit_expense',
  label: 'Submit',
  objectName: 'psa_expense',
  icon: 'send',
  operation: 'update',
  patch: { status: 'submitted' },
  locations: ['record'],
  variant: 'primary',
  visible: P`has(record.status) && record.status in ["draft", "rejected"]
    && has(record.owner_id) && record.owner_id == current_user.id && current_user.can("psa_expense", "edit")`,
  successMessage: '{{ record.name }} submitted for approval.',
  refreshAfter: true,
};
