// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { P } from '@objectstack/spec';
import type { NavigationItemInput } from '@objectstack/spec/ui';
import { CAN_BE_APPROVER } from './_who.js';

/** The menu group Expenses. As in `projects.menu.ts`, an administrator to whom money is closed opens a page that says why. */
export const ExpensesMenu: NavigationItemInput = {
  id: 'group_expenses', type: 'group', label: 'Expenses', icon: 'receipt', expanded: true,
  children: [
    { id: 'nav_my_expenses', type: 'object', objectName: 'psa_expense', viewName: 'my_expenses', label: 'My Expenses', icon: 'receipt', visible: P`current_user.hasCapability('psa.see_expenses')` },
    { id: 'nav_expenses_to_approve', type: 'object', objectName: 'psa_expense', viewName: 'expenses_to_approve', label: 'Expenses to Approve', icon: 'clipboard-check', visible: CAN_BE_APPROVER },
    { id: 'nav_expenses', type: 'object', objectName: 'psa_expense', label: 'All Expenses', icon: 'list', visible: P`current_user.hasCapability('psa.see_expenses') && current_user.positions.exists(p, p in ["psa_project_manager", "psa_delivery_lead", "psa_finance", "platform_admin", "org_owner", "org_admin"])` },
    { id: 'nav_expenses_closed', type: 'page', pageName: 'expenses_closed', label: 'All Expenses', icon: 'list', requiresObject: 'psa_expense', visible: P`current_user.hasCapability('setup.write') && !current_user.hasCapability('psa.see_expenses')` },
  ],
};
