// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { P } from '@objectstack/spec';
import type { NavigationItemInput } from '@objectstack/spec/ui';

/**
 * Who can be asked to decide a timesheet: whoever manages the project, a delivery lead when it is that person's own or nobody manages
 * the project, and an administrator when no delivery lead is left.
 * It keeps a menu entry out of the way of the others and protects nothing: what they may read is `src/security`.
 */
const CAN_BE_APPROVER = P`current_user.positions.exists(p, p in
  ["psa_project_manager", "psa_delivery_lead", "platform_admin", "org_owner", "org_admin"])`;

/** Who sees the weeks of others. It too protects nothing. */
const SEES_WEEKS = P`current_user.positions.exists(p, p in
  ["psa_project_manager", "psa_delivery_lead", "psa_finance", "platform_admin"])`;

/** Who closes time. The others read through which day it is closed in the message that refuses their hours. */
const CLOSES_TIME = P`"psa_finance" in current_user.positions`;

/** The menu group Time. */
export const TimeMenu: NavigationItemInput = {
  id: 'group_time', type: 'group', label: 'Time', icon: 'clock', expanded: true,
  children: [
    { id: 'nav_my_week', type: 'object', objectName: 'psa_time_entry', viewName: 'my_week_time', label: 'My Week', icon: 'calendar-days' },
    { id: 'nav_my_week_timesheets', type: 'object', objectName: 'psa_timesheet', viewName: 'my_week_timesheets', label: 'Submit This Week', icon: 'send' },
    { id: 'nav_my_timesheets', type: 'object', objectName: 'psa_timesheet', viewName: 'my_timesheets', label: 'My Timesheets', icon: 'clock' },
    { id: 'nav_timesheets_to_approve', type: 'object', objectName: 'psa_timesheet', viewName: 'timesheets_to_approve', label: 'Timesheets to Approve', icon: 'clipboard-check', visible: CAN_BE_APPROVER },
    { id: 'nav_not_submitted', type: 'object', objectName: 'psa_person_week', viewName: 'not_submitted', label: 'Not Submitted', icon: 'calendar-x', visible: SEES_WEEKS },
    { id: 'nav_inbox', type: 'component', componentRef: 'approvals:inbox', label: 'Inbox', icon: 'inbox', requiresObject: 'sys_approval_request' },
    // The one row of settings. Its id is known to the server alone.
    { id: 'nav_settings', type: 'object', objectName: 'psa_settings', recordId: '{data}', label: 'Closed Time', icon: 'calendar-check', visible: CLOSES_TIME,
      dataSource: { provider: 'api', read: { url: '/api/v1/data/psa_settings?top=1' }, path: 'records.0.id' } },
  ],
};
