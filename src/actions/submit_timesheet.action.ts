// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import type { Action } from '@objectstack/spec/ui';
import { P } from '@objectstack/spec';

/**
 * Submit a timesheet for approval: the same write, as the caller, as setting Status.
 */
export const SubmitTimesheetAction: Action = {
  name: 'submit_timesheet',
  label: 'Submit',
  objectName: 'psa_timesheet',
  icon: 'send',
  operation: 'update',
  patch: { status: 'submitted' },
  locations: ['record'],
  variant: 'primary',
  visible: P`has(record.status) && record.status == "draft" && current_user.can("psa_timesheet", "edit")`,
  successMessage: 'Timesheet {{ record.name }} submitted for approval.',
  refreshAfter: true,
};
