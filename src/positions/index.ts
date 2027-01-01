// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

/** What an administrator assigns to people; each hands out one permission set. */
export const DeliveryLead = {
  name: 'psa_delivery_lead',
  label: 'Delivery Lead',
  description: 'Leads delivery: reads every project with its cost and margin, and keeps the rate cards.',
  permissionSets: ['psa_delivery_lead'],
};
export const ProjectManager = {
  name: 'psa_project_manager',
  label: 'Project Manager',
  description: 'Opens and runs projects, staffs them and approves the team\'s timesheets.',
  permissionSets: ['psa_project_manager'],
};
export const ProjectTeamMember = {
  name: 'psa_team_member',
  label: 'Project Team Member',
  description: 'A consultant: books time on the projects they are staffed on.',
  permissionSets: ['psa_project_member'],
};
