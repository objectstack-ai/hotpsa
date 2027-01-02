// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { P } from '@objectstack/spec';
import type { Hook } from '@objectstack/spec/data';
import { dropLeftEmpty, followTimesheet } from '../logic/weeks_follow.js';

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

/** `timesheet_emptied`: a rejected timesheet, or one that was sent back, goes once the save that emptied it is stored and has put no other hours on it. */
const timesheetEmptied: Hook = {
  name: 'timesheet_emptied',
  object: 'psa_timesheet',
  events: ['afterUpdate'],
  priority: 220,
  async: true,
  // Each booking saves the total of its timesheet, and this is not for those.
  condition: P`record.status == previous.status && (record.status == "rejected" || record.sent_back_reason != null)`,
  runAs: 'system',
  description: 'Delete a rejected timesheet that was left without hours.',
  handler: dropLeftEmpty,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
};

export default [timesheetWeek, timesheetEmptied];
