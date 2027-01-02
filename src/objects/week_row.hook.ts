// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook } from '@objectstack/spec/data';
import { readTypedDays, writeEntries } from '../logic/week_row.js';

/*
 * What somebody types in My Week becomes time entries. The rows that the app itself writes (`src/logic/week_rows.ts`) pass both hooks by, so
 * nothing runs in a circle: typed row, entries, and the row once more, as the system.
 *
 * Only the days that the person changed are handled. So the open days of a week are saved while others are closed, and what another window saved on
 * another day stays.
 */

/** `week_row_typed`: reads the days, and takes the turn of the whole week. As the system, since it holds projects and staffing. */
const typed: Hook = {
  name: 'week_row_typed',
  object: 'psa_week_row',
  events: ['beforeUpdate'],
  priority: 40,
  runAs: 'system',
  refusals: {
    VALIDATION_FAILED: {
      message: '"{{typed}}" on {{day}} are no hours of a day. Write them as 1.5, 1,5 or 1:30, from 0.25 to 24, or leave the day empty.',
      status: 400,
      params: ['typed', 'day'],
    },
    RECORD_LOCKED: {
      message: 'These hours cannot be changed now.',
      status: 409,
      reasons: {
        submitted: { message: 'The timesheet of this project and week has been submitted, so its hours cannot change. To correct them, recall it from its approval.' },
        approved: { message: 'The timesheet of this project and week has been approved, so its hours stay as they are.' },
      },
    },
  },
  description: 'Read the hours that were typed, and let the saves of several people follow one another.',
  handler: readTypedDays,
  capabilities: ['api.read', 'api.write'],
};

/** `week_row_entries`: as the person, so that every rule of an entry holds here too. */
const entries: Hook = {
  name: 'week_row_entries',
  object: 'psa_week_row',
  events: ['afterUpdate'],
  priority: 100,
  refusals: {
    VALIDATION_FAILED: {
      message: 'There are several time entries for this job on {{day}}, so it is not clear which one to change. Delete all but one of them first.',
      status: 400,
      params: ['day'],
    },
  },
  description: 'Add, change and delete the time entries of the days that were typed.',
  handler: writeEntries,
  capabilities: ['api.read', 'api.write'],
};

export default [typed, entries];
