// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { FULL, OWN, WRITE } from './_levels.js';

/**
 * What each of the sets may do with timesheets and time entries, and with the weeks of people. Everybody says for themselves that there was
 * nothing to book; for whom else, `person_week.hook.ts` decides. A project manager reaches all weeks here, and `TIME_POLICIES` takes away those that
 * are not theirs.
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
    psa_person_week: { ...WRITE, readScope: 'org' as const, writeScope: 'org' as const },
  },
  lead: {
    psa_timesheet: { ...FULL, viewAllRecords: true },
    psa_time_entry: FULL,
    psa_person_week: { ...WRITE, viewAllRecords: true, writeScope: 'org' as const },
  },
  finance: {
    psa_timesheet: { ...FULL, viewAllRecords: true },
    psa_time_entry: FULL,
    psa_person_week: { ...WRITE, viewAllRecords: true },
  },
};

/**
 * Of the weeks of people a project manager reads and changes their own, and those of whoever is on an active project that they manage
 * (`membershipKeys` of `psa_project`). One of them is enough.
 *
 * ⛔ A policy of one set narrows what the other sets of the same person open. So each set that opens all weeks says so here too, and the manager's
 * says it for the administrators of the platform. An administrator of the organization alone sees no weeks, and so none here.
 */
export const TIME_POLICIES = {
  manager: [
    { name: 'psa_person_week_own', label: 'Their Own Weeks', object: 'psa_person_week', operation: 'all' as const, using: 'person == current_user.id' },
    { name: 'psa_person_week_team', label: 'Weeks of Their Team', object: 'psa_person_week', operation: 'all' as const, using: 'person in current_user.psa_my_team_ids' },
    { name: 'psa_person_week_administrator', label: 'All Weeks, for Administrators', object: 'psa_person_week', operation: 'all' as const, using: 'true', positions: ['platform_admin'] },
  ],
  lead: [{ name: 'psa_person_week_all', label: 'All Weeks', object: 'psa_person_week', operation: 'all' as const, using: 'true' }],
  finance: [{ name: 'psa_person_week_read', label: 'All Weeks to Read', object: 'psa_person_week', operation: 'select' as const, using: 'true' }],
};
