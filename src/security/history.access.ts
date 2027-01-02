// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

/**
 * What a position reads of the history of records, on the record and in every list of it. Whoever reads a record reads its history. Of hours,
 * timesheets and expenses, project managers and team members read its approvals alone; project directors, Finance and administrators read all of it.
 *
 * ⛔ A policy of one set narrows what the other sets of the same person open. So each set that opens the whole history says so here too, and the
 * narrow ones say it for the administrators of the platform. An object whose history is for the same people is added to the list below, and to
 * `history` in `test/postgres/access.table.ts`.
 */
const APPROVALS_ALONE = ['psa_time_entry', 'psa_timesheet', 'psa_expense'];

const history = (name: string, label: string, using: string) => ({ name, label, object: 'sys_activity', operation: 'select' as const, using });
const NARROW = [
  history('psa_history_approvals', 'History, and of Hours, Timesheets and Expenses the Approvals Alone', `source_object == "sys_approval_request" || !(object_name in ${JSON.stringify(APPROVALS_ALONE)})`),
  { ...history('psa_history_administrator', 'All History, for Administrators', 'true'), positions: ['platform_admin'] },
];
const WHOLE = [history('psa_history_all', 'All History', 'true')];

export const HISTORY_ACCESS = { member: NARROW, manager: NARROW, lead: WHOLE, finance: WHOLE };
