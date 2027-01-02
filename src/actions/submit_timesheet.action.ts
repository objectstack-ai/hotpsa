// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Action } from '@objectstack/spec/ui';
import { P } from '@objectstack/spec';

/**
 * Submit a timesheet for approval: the same write, as the caller, as setting Status.
 * Only the person whose hours they are finds it; `timesheet_submit` refuses anybody else.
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
  visible: P`has(record.status) && (record.status == "draft" || record.status == "rejected")
    && has(record.owner_id) && record.owner_id == current_user.id && current_user.can("psa_timesheet", "edit")`,
  successMessage: 'Timesheet {{ record.name }} submitted for approval.',
  refreshAfter: true,
};
