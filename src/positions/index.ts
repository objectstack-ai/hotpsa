// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

/** What an administrator assigns to people; each hands out one permission set. */
export const DeliveryLead = {
  name: 'psa_delivery_lead',
  label: 'Project Director',
  description: 'Leads delivery: reads and edits every project with its prices, approves the project managers\' own time and expenses, and keeps the people and the prices on the rate cards. Sees cost and margin once Sees Cost is ticked on the person.',
  permissionSets: ['psa_delivery_lead'],
};
export const ProjectManager = {
  name: 'psa_project_manager',
  label: 'Project Manager',
  description: 'Opens and runs projects, staffs them and approves the team\'s timesheets and expenses. Sees cost and margin of the projects they manage once Sees Cost is ticked on the person.',
  permissionSets: ['psa_project_manager'],
};
export const ProjectTeamMember = {
  name: 'psa_team_member',
  label: 'Project Team Member',
  description: 'A consultant: books time and enters expenses on the projects they are staffed on.',
  permissionSets: ['psa_project_member'],
};
export const Finance = {
  name: 'psa_finance',
  label: 'Project Accountant',
  description: 'Reads every project with its cost and margin, keeps the rate cards and the people, closes time, and decides who sees cost.',
  permissionSets: ['psa_finance'],
};
