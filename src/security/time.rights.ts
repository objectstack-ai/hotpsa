// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { FULL, OWN, WRITE } from './_levels.js';

/**
 * What each of the sets may do with timesheets and time entries, and with the weeks of people. Everybody says for themselves that there was
 * nothing to book; for whom else, `person_week.hook.ts` decides.
 */
export const TIME_RIGHTS = {
  member: {
    psa_timesheet: { ...FULL, ...OWN },
    psa_time_entry: FULL,
    psa_person_week: { ...WRITE, ...OWN },
  },
  manager: {
    psa_timesheet: { ...FULL, ...OWN },
    psa_time_entry: FULL,
    psa_person_week: { ...WRITE, ...OWN },
  },
  lead: {
    psa_timesheet: { ...FULL, viewAllRecords: true },
    psa_time_entry: FULL,
    psa_person_week: { ...WRITE, viewAllRecords: true },
  },
  finance: {
    psa_timesheet: { ...FULL, viewAllRecords: true },
    psa_time_entry: FULL,
    psa_person_week: { ...WRITE, viewAllRecords: true },
  },
};
