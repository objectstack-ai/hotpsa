// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { sentBackFlow } from './_sent_back.js';

export const TimesheetSentBackFlow = sentBackFlow({
  name: 'timesheet_sent_back',
  label: 'Timesheet Sent Back',
  description: 'When an approved timesheet is sent back: tells the person whose hours they are, with the reason.',
  object: 'psa_timesheet',
  start: 'Start (timesheet sent back)',
  title: 'Your timesheet was sent back: {{ record.name }}',
});
