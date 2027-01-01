// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { P } from '@objectstack/spec';

/**
 * Who reaches a private timesheet: the people the record itself names. The approver reads it
 * and decides in the Inbox, where the flow writes the status. The hours are the person's.
 */
export const TimesheetApproverReadSharingRule = {
  name: 'timesheet_approver_read',
  label: 'Timesheets — Approver',
  object: 'psa_timesheet',
  type: 'criteria' as const,
  condition: P`record.id != ""`,
  accessLevel: 'read' as const,
  sharedWith: { type: 'field' as const, value: 'approver' },
};
