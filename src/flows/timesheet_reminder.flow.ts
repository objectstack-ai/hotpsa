// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';

type Node = Automation.Flow['nodes'][number];

const NOTHING = 'If you did not work in that week, open this message and choose Nothing to Book.';
const remind = (id: string, label: string, what: string): Node => ({
  id,
  type: 'notify',
  label,
  config: {
    recipients: cel`record.person`,
    title: 'Your hours of the week from {{ record.week_start | date:long }} are not submitted',
    message: `${what} ${NOTHING}`,
    dedupKey: 'psa_person_week {{ record.id }}',
  },
});

/**
 * Tells somebody that hours of a week are missing. Who that is, and that it happens once, is settled when `reminded_at` is set
 * (`person_week.hook.ts`), on Monday at 9 (`timesheet_reminder.job.ts`).
 *
 * Where time is closed in a part of the week, it names the days that are still open. It looks at the settings itself, so it says what holds
 * when it is sent. Nobody is asked for a week in which every day is closed (`src/logic/check_week.ts`); if the last day was closed in between, nothing is sent.
 */
export const TimesheetReminderFlow: Automation.Flow = {
  name: 'timesheet_reminder',
  label: 'Timesheet Reminder',
  description: 'Reminds a person of the hours of last week that they have not submitted.',
  type: 'record_change',
  status: 'active',
  runAs: 'system',
  variables: [
    { name: 'settings', type: 'object', isInput: false, isOutput: false },
    { name: 'monday', type: 'date', isInput: false, isOutput: false },
    { name: 'sunday', type: 'date', isInput: false, isOutput: false },
    { name: 'open_from', type: 'date', isInput: false, isOutput: false },
  ],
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
      id: 'find_settings',
      type: 'get_record',
      label: 'Find through which day time is closed',
      config: { objectName: 'psa_settings', filter: { name: 'Settings' }, fields: ['id', 'closed_through'], outputVariable: 'settings' },
    },
    {
      id: 'work_out_days',
      type: 'assignment',
      label: 'Work out the first open day of the week',
      config: {
        assignments: {
          monday: cel`isoDate(date(record.week_start))`,
          sunday: cel`isoDate(addDays(record.week_start, 6))`,
          open_from: cel`vars.settings == null || vars.settings.closed_through == null || date(vars.settings.closed_through) < date(record.week_start) ? isoDate(date(record.week_start)) : isoDate(addDays(vars.settings.closed_through, 1))`,
        },
      },
    },
    { id: 'which_days', type: 'decision', label: 'Which days are still open?' },
    remind('remind', 'Remind the Person', 'Book what is missing, and submit it under My Timesheets.'),
    remind('remind_open_days', 'Remind the Person of the Open Days', 'The days from {{ open_from | date:long }} to {{ sunday | date:long }} are still open. Book what is missing on them, and submit the week under My Timesheets. The days before are closed.'),
    remind('remind_last_day', 'Remind the Person of the Last Day', 'Only {{ sunday | date:long }} is still open. Book what is missing on that day, and submit the week under My Timesheets. The days before are closed.'),
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e_start', source: 'start', target: 'find_settings', type: 'default' },
    { id: 'e_settings', source: 'find_settings', target: 'work_out_days', type: 'default' },
    { id: 'e_days', source: 'work_out_days', target: 'which_days', type: 'default' },
    { id: 'e_all', source: 'which_days', target: 'remind', type: 'conditional', label: 'all', condition: P`vars.open_from == vars.monday` },
    { id: 'e_some', source: 'which_days', target: 'remind_open_days', type: 'conditional', label: 'some', condition: P`vars.open_from > vars.monday && vars.open_from < vars.sunday` },
    { id: 'e_last', source: 'which_days', target: 'remind_last_day', type: 'conditional', label: 'the last', condition: P`vars.open_from == vars.sunday` },
    { id: 'e_none', source: 'which_days', target: 'end', type: 'conditional', label: 'none', condition: P`vars.open_from > vars.sunday` },
    { id: 'e_reminded', source: 'remind', target: 'end', type: 'default' },
    { id: 'e_reminded_open', source: 'remind_open_days', target: 'end', type: 'default' },
    { id: 'e_reminded_last', source: 'remind_last_day', target: 'end', type: 'default' },
  ],
};
