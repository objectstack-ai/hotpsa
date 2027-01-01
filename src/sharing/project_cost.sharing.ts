// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { P } from '@objectstack/spec';

/**
 * Who the cost of a project is shared with. ⛔ Not yet who reads it: the permission sets ask for *Sees Cost* too
 * (`src/security/project_cost.access.ts`). Nobody on the team is here.
 */
export const ProjectCostManagerSharingRule = {
  name: 'project_cost_manager',
  label: 'Project Margins — Project Manager',
  object: 'psa_project_cost',
  type: 'criteria' as const,
  condition: P`record.id != ""`,
  accessLevel: 'read' as const,
  sharedWith: { type: 'field' as const, value: 'project_manager' },
};

export const ProjectCostDirectorSharingRule = {
  name: 'project_cost_director',
  label: 'Project Margins — Project Director',
  object: 'psa_project_cost',
  type: 'criteria' as const,
  condition: P`record.id != ""`,
  accessLevel: 'read' as const,
  sharedWith: { type: 'position' as const, value: 'psa_delivery_lead' },
};
