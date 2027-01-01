// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { NavigationItemInput } from '@objectstack/spec/ui';

/** The menu group Projects. */
export const ProjectsMenu: NavigationItemInput = {
  id: 'group_projects', type: 'group', label: 'Projects', icon: 'briefcase', expanded: true,
  children: [
    { id: 'nav_projects', type: 'object', objectName: 'psa_project', label: 'All Projects', icon: 'briefcase' },
    { id: 'nav_my_projects', type: 'object', objectName: 'psa_project', viewName: 'my_projects', label: 'My Projects', icon: 'user-check' },
    { id: 'nav_project_margins', type: 'object', objectName: 'psa_project_cost', label: 'Project Margins', icon: 'chart-line', requiresObject: 'psa_project_cost' },
    { id: 'nav_project_members', type: 'object', objectName: 'psa_project_member', label: 'Staffing', icon: 'user-plus' },
  ],
};
