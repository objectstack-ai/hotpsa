// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import { FULL, OWN } from './_levels.js';

/** What each of the sets may do with timesheets and time entries. */
export const TIME_RIGHTS = {
  member: {
    psa_timesheet: { ...FULL, ...OWN },
    psa_time_entry: FULL,
  },
  manager: {
    psa_timesheet: { ...FULL, ...OWN },
    psa_time_entry: FULL,
  },
  lead: {
    psa_timesheet: { ...FULL, viewAllRecords: true },
    psa_time_entry: FULL,
  },
  finance: {
    psa_timesheet: { ...FULL, viewAllRecords: true },
    psa_time_entry: FULL,
  },
};
