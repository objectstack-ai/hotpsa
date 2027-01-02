// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { approvalFlow } from './_approval.js';

export const TimesheetApprovalFlow = approvalFlow({
  name: 'timesheet_approval',
  label: 'Timesheet Approval',
  description: 'When a timesheet is submitted: the project manager approves or rejects it from their Inbox, or a project director when it is the project manager\'s own.',
  object: 'psa_timesheet',
  start: 'Start (timesheet submitted)',
  review: 'Timesheet Review',
  leftOut: ['owner_id', 'entered_by'],
});
