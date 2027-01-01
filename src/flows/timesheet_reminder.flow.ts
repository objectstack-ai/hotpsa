// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';

/**
 * Tells somebody that hours of a week are missing. Who that is, and that it happens once, is settled when `reminded_at` is set
 * (`person_week.hook.ts`), on Monday at 9 (`timesheet_reminder.job.ts`).
 */
export const TimesheetReminderFlow: Automation.Flow = {
  name: 'timesheet_reminder',
  label: 'Timesheet Reminder',
  description: 'Reminds a person of the hours of last week that they have not submitted.',
  type: 'record_change',
  status: 'active',
  runAs: 'system',
  variables: [],
  nodes: [
    {
      id: 'start',
      type: 'start',
      label: 'Start (hours are missing)',
      config: {
        objectName: 'psa_person_week',
        triggerType: 'record-after-write',
        condition: P`has(record.reminded_at) && record.reminded_at != null && (previous == null || !has(previous.reminded_at) || previous.reminded_at == null)`,
      },
    },
    {
      id: 'remind',
      type: 'notify',
      label: 'Remind the Person',
      config: {
        recipients: cel`record.person`,
        title: 'Your hours of the week from {{ record.week_start | date:long }} are not submitted',
        message: 'Book what is missing, and submit it under My Timesheets. If you did not work in that week, open this message and choose Nothing to Book.',
        dedupKey: 'psa_person_week {{ record.id }}',
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e_start', source: 'start', target: 'remind', type: 'default' },
    { id: 'e_end', source: 'remind', target: 'end', type: 'default' },
  ],
};
