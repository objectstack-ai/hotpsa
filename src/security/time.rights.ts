// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { FULL, OWN, READ, WRITE } from './_levels.js';

/** A row of My Week is read and typed in by its person alone, whatever position they hold. The app makes it and takes it away. */
const ROW = { ...READ, allowEdit: true, ...OWN };
const WEEK_ROW_POLICY = { name: 'psa_week_row_own', label: 'Their Own Rows of My Week', object: 'psa_week_row', operation: 'all' as const, using: 'owner_id == current_user.id' };

/**
 * What each of the sets may do with timesheets and time entries, and with the weeks of people. Everybody says for themselves that there was
 * nothing to book; for whom else, `person_week.hook.ts` decides. A project manager reaches all timesheets and weeks here, and `TIME_POLICIES` takes
 * away those that are not theirs. Hours follow their timesheet.
 */
export const TIME_RIGHTS = {
  member: {
    psa_timesheet: { ...FULL, ...OWN },
    psa_time_entry: FULL,
    psa_person_week: { ...WRITE, ...OWN },
    psa_week_row: ROW,
  },
  manager: {
    psa_timesheet: { ...FULL, readScope: 'org' as const },
    psa_time_entry: FULL,
    psa_person_week: { ...WRITE, readScope: 'org' as const, writeScope: 'org' as const },
    psa_week_row: ROW,
  },
  lead: {
    psa_timesheet: { ...FULL, viewAllRecords: true },
    psa_time_entry: FULL,
    psa_person_week: { ...WRITE, viewAllRecords: true, writeScope: 'org' as const },
    psa_week_row: ROW,
  },
  finance: {
    psa_timesheet: { ...FULL, viewAllRecords: true },
    psa_time_entry: FULL,
    psa_person_week: { ...WRITE, viewAllRecords: true },
    psa_week_row: ROW,
  },
};

/**
 * Of the timesheets a project manager reads their own, and of the projects that they manage now (`membershipKeys` of `psa_project`) those that are
 * submitted or approved, and the rejected ones that they were asked about. So a project that is handed over changes none of its timesheets. Whoever is
 * asked to decide one reads it from the platform, for as long as they are asked. ⛔ Never by `approver` alone: it still names the former manager.
 *
 * Of the weeks of people a project manager reads and changes their own, and those of whoever is on an active project that they manage
 * (`membershipKeys` of `psa_project`). One of them is enough.
 *
 * ⛔ A policy of one set narrows what the other sets of the same person open. So each set that opens all timesheets or weeks says so here too, and the
 * manager's says it for the administrators of the platform. An administrator of the organization alone sees no weeks, and so none here.
 */
export const TIME_POLICIES = {
  member: [WEEK_ROW_POLICY],
  manager: [
    { name: 'psa_timesheet_own', label: 'Their Own Timesheets', object: 'psa_timesheet', operation: 'select' as const, using: 'owner_id == current_user.id' },
    { name: 'psa_timesheet_managed', label: 'Timesheets of the Projects They Manage', object: 'psa_timesheet', operation: 'select' as const, using: 'psa_project in current_user.psa_managed_project_ids && status in ["submitted", "approved"]' },
    { name: 'psa_timesheet_rejected', label: 'Timesheets They Were Asked About, Once Rejected', object: 'psa_timesheet', operation: 'select' as const, using: 'psa_project in current_user.psa_managed_project_ids && status == "rejected" && approver == current_user.id' },
    { name: 'psa_timesheet_administrator', label: 'All Timesheets, for Administrators', object: 'psa_timesheet', operation: 'select' as const, using: 'true', positions: ['platform_admin'] },
    { name: 'psa_person_week_own', label: 'Their Own Weeks', object: 'psa_person_week', operation: 'all' as const, using: 'person == current_user.id' },
    { name: 'psa_person_week_team', label: 'Weeks of Their Team', object: 'psa_person_week', operation: 'all' as const, using: 'person in current_user.psa_my_team_ids' },
    { name: 'psa_person_week_administrator', label: 'All Weeks, for Administrators', object: 'psa_person_week', operation: 'all' as const, using: 'true', positions: ['platform_admin'] },
    WEEK_ROW_POLICY,
  ],
  lead: [
    { name: 'psa_timesheet_all', label: 'All Timesheets', object: 'psa_timesheet', operation: 'select' as const, using: 'true' },
    { name: 'psa_person_week_all', label: 'All Weeks', object: 'psa_person_week', operation: 'all' as const, using: 'true' },
    WEEK_ROW_POLICY,
  ],
  finance: [
    { name: 'psa_timesheet_read', label: 'All Timesheets to Read', object: 'psa_timesheet', operation: 'select' as const, using: 'true' },
    { name: 'psa_person_week_read', label: 'All Weeks to Read', object: 'psa_person_week', operation: 'select' as const, using: 'true' },
    WEEK_ROW_POLICY,
  ],
};
