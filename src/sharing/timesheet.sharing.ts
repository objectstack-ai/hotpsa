// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import { P } from '@objectstack/spec';

/**
 * Who reaches a private timesheet: the people the record itself names.
 */
export const TimesheetApproverEditSharingRule = {
  name: 'timesheet_approver_edit',
  label: 'Timesheets — Approver',
  object: 'psa_timesheet',
  type: 'criteria' as const,
  condition: P`record.id != ""`,
  accessLevel: 'edit' as const,
  sharedWith: { type: 'field' as const, value: 'approver' },
};
