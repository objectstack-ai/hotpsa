// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import { App } from '@objectstack/spec/ui';

/** The app and its menu. */
export const PsaApp = App.create({
  name: 'psa',
  label: 'HotPSA',
  description: 'Customers, projects, the people staffed on them, their time, and the margin that results',
  icon: 'briefcase',
  branding: { primaryColor: '#0F766E' },
  navigation: [
    {
      id: 'group_projects', type: 'group', label: 'Projects', icon: 'briefcase', expanded: true,
      children: [
        { id: 'nav_projects', type: 'object', objectName: 'psa_project', label: 'All Projects', icon: 'briefcase' },
        { id: 'nav_my_projects', type: 'object', objectName: 'psa_project', viewName: 'my_projects', label: 'My Projects', icon: 'user-check' },
        { id: 'nav_project_members', type: 'object', objectName: 'psa_project_member', label: 'Staffing', icon: 'user-plus' },
      ],
    },
    {
      id: 'group_time', type: 'group', label: 'Time', icon: 'clock', expanded: true,
      children: [
        { id: 'nav_my_week', type: 'object', objectName: 'psa_time_entry', viewName: 'my_week_time', label: 'My Week', icon: 'calendar-days' },
        { id: 'nav_my_week_timesheets', type: 'object', objectName: 'psa_timesheet', viewName: 'my_week_timesheets', label: 'Submit This Week', icon: 'send' },
        { id: 'nav_my_timesheets', type: 'object', objectName: 'psa_timesheet', viewName: 'my_timesheets', label: 'My Timesheets', icon: 'clock' },
        { id: 'nav_timesheets_to_approve', type: 'object', objectName: 'psa_timesheet', viewName: 'timesheets_to_approve', label: 'Timesheets to Approve', icon: 'clipboard-check' },
        { id: 'nav_inbox', type: 'component', componentRef: 'approvals:inbox', label: 'Inbox', icon: 'inbox', requiresObject: 'sys_approval_request' },
      ],
    },
    {
      id: 'group_customers', type: 'group', label: 'Customers', icon: 'building', expanded: true,
      children: [
        { id: 'nav_customers', type: 'object', objectName: 'psa_customer', label: 'Customers', icon: 'building' },
        { id: 'nav_contacts', type: 'object', objectName: 'psa_contact', label: 'Contacts', icon: 'contact' },
      ],
    },
    {
      id: 'group_rates', type: 'group', label: 'Rates', icon: 'badge-dollar-sign', expanded: false,
      children: [
        { id: 'nav_rate_cards', type: 'object', objectName: 'psa_rate_card', label: 'Rate Cards', icon: 'badge-dollar-sign' },
      ],
    },
  ],
});
