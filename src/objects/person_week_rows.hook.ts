// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook } from '@objectstack/spec/data';
import { rowsOfNewWeek } from '../logic/weeks_follow.js';

/** A new week has its rows at once, whoever made it: the app ahead of time, or somebody who says that there was nothing to book. `person_week.hook.ts` holds the person by now. */
const personWeekRows: Hook = {
  name: 'person_week_rows',
  object: 'psa_person_week',
  events: ['afterInsert'],
  priority: 100,
  runAs: 'system',
  description: 'Give a new week its rows, one for each job.',
  handler: rowsOfNewWeek,
  capabilities: ['api.read', 'api.write'],
};

export default personWeekRows;
