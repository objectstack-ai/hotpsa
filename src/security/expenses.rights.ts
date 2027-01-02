// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { FULL, OWN } from './_levels.js';

/**
 * What each of the sets may do with expenses. Everybody enters, changes and deletes their own, as far as `expense.hook.ts` lets them. A project
 * manager reaches all of them here, and `EXPENSE_POLICIES` takes away those that are not theirs to read.
 */
export const EXPENSE_RIGHTS = {
  member: {
    psa_expense: { ...FULL, ...OWN },
  },
  manager: {
    psa_expense: { ...FULL, readScope: 'org' as const },
  },
  lead: {
    psa_expense: { ...FULL, viewAllRecords: true },
  },
  finance: {
    psa_expense: { ...FULL, viewAllRecords: true },
  },
};

/**
 * Of the expenses a project manager reads their own, and those that are submitted or approved on a project that they manage now
 * (`membershipKeys` of `psa_project`). One of these is enough. Whoever is asked to decide one reads it from the platform, for as long as they are
 * asked. ⛔ Never by `approver`: it still names the former manager after the request was handed to somebody else.
 *
 * ⛔ A policy of one set narrows what the other sets of the same person open. So each set that opens all expenses says so here too, and the
 * manager's says it for administrators.
 */
export const EXPENSE_POLICIES = {
  manager: [
    { name: 'psa_expense_own', label: 'Their Own Expenses', object: 'psa_expense', operation: 'select' as const, using: 'owner_id == current_user.id' },
    { name: 'psa_expense_managed', label: 'Expenses of the Projects They Manage', object: 'psa_expense', operation: 'select' as const, using: 'psa_project in current_user.psa_managed_project_ids && status in ["submitted", "approved"]' },
    { name: 'psa_expense_administrator', label: 'All Expenses, for Administrators', object: 'psa_expense', operation: 'select' as const, using: 'true', positions: ['platform_admin'] },
  ],
  lead: [{ name: 'psa_expense_all', label: 'All Expenses', object: 'psa_expense', operation: 'select' as const, using: 'true' }],
  finance: [{ name: 'psa_expense_read', label: 'All Expenses to Read', object: 'psa_expense', operation: 'select' as const, using: 'true' }],
};
