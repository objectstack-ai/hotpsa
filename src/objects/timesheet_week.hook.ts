// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook } from '@objectstack/spec/data';
import { followTimesheet } from '../logic/weeks_follow.js';

/**
 * A timesheet that is submitted, decided, recalled, sent back, moved or deleted reaches the week of its person and its rows, if it has one. As the
 * system, since nobody writes what a week says.
 */
const timesheetWeek: Hook = {
  name: 'timesheet_week',
  object: 'psa_timesheet',
  events: ['afterUpdate', 'afterDelete', 'afterRestore'],
  priority: 210, // after `time_entry_closed_day.hook.ts`, which holds the settings
  runAs: 'system',
  description: 'Keep the weeks of a person in step with the state of their timesheets.',
  handler: followTimesheet,
  capabilities: ['api.read', 'api.write'],
};

export default timesheetWeek;
