// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { P } from '@objectstack/spec';
import type { NavigationItemInput } from '@objectstack/spec/ui';

/** The menu group Projects. */
export const ProjectsMenu: NavigationItemInput = {
  id: 'group_projects', type: 'group', label: 'Projects', icon: 'briefcase', expanded: true,
  children: [
    { id: 'nav_projects', type: 'object', objectName: 'psa_project', label: 'All Projects', icon: 'briefcase' },
    { id: 'nav_my_projects', type: 'object', objectName: 'psa_project', viewName: 'my_projects', label: 'My Projects', icon: 'user-check' },
    // One of the two: an administrator to whom money is closed reads on a page of its own why, and everybody else opens the list.
    { id: 'nav_project_margins', type: 'object', objectName: 'psa_project_cost', label: 'Project Margins', icon: 'chart-line', requiresObject: 'psa_project_cost', visible: P`!current_user.hasCapability('setup.write') || current_user.hasCapability('psa.see_project_cost')` },
    { id: 'nav_project_margins_closed', type: 'page', pageName: 'project_margins_closed', label: 'Project Margins', icon: 'chart-line', requiresObject: 'psa_project_cost', visible: P`current_user.hasCapability('setup.write') && !current_user.hasCapability('psa.see_project_cost')` },
    { id: 'nav_project_jobs', type: 'object', objectName: 'psa_project_job', label: 'Jobs', icon: 'hard-hat' },
    { id: 'nav_estimates_to_update', type: 'object', objectName: 'psa_project_job', viewName: 'estimates_to_update', label: 'Estimates to Update', icon: 'hourglass', visible: P`"psa_project_manager" in current_user.positions` },
    { id: 'nav_all_estimates_to_update', type: 'object', objectName: 'psa_project_job', viewName: 'all_estimates_to_update', label: 'All Estimates to Update', icon: 'hourglass', visible: P`"psa_delivery_lead" in current_user.positions` },
    { id: 'nav_project_members', type: 'object', objectName: 'psa_project_member', label: 'Staffing', icon: 'user-plus' },
  ],
};
