// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { defineJob } from '@objectstack/spec';
import { checkWeekByClock } from '../logic/check_week.js';

/**
 * Monday at 9 in the company's time zone. The time zone of a schedule stands in the metadata and cannot follow a setting, so the job
 * comes every quarter of an hour while it can be Monday somewhere, and asks the clock of the company itself (`ctx.timezone`).
 * A quarter, because some time zones are 30 or 45 minutes off the hour.
 */
export const TimesheetReminderJob = defineJob({
  name: 'psa_timesheet_reminder',
  label: 'Timesheet Reminder',
  description: 'On Monday at 9 in the company\'s time zone: asks everybody on an active project for the hours of last week that they have not submitted.',
  schedule: { type: 'cron', expression: '*/15 * * * 0-2', timezone: 'UTC' },
  handler: checkWeekByClock,
  capabilities: ['api.read', 'api.write', 'api.transaction', 'log'],
  timeoutMs: 600_000,
});
