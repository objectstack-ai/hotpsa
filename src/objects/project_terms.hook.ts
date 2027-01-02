// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook } from '@objectstack/spec/data';
import { followProjectTerms, keepProjectTerms } from '../logic/project_terms.js';

/**
 * What was agreed with the customer. On the day on which a project is confirmed for the first time, its contract value, its cap and the budget
 * hours of its jobs are kept beside the current ones; what is first entered later that day counts too (rule 33). As the system, since nobody writes these.
 */
const projectTerms: Hook = {
  name: 'project_terms',
  object: 'psa_project',
  events: ['beforeInsert', 'beforeUpdate'],
  // After `project_manager_needed`, which takes the staffing rows before it holds the project.
  priority: 105,
  runAs: 'system',
  description: 'Keep the contract value and the cap of the day on which the project was confirmed.',
  handler: keepProjectTerms,
  capabilities: ['api.read', 'api.write'],
};

const projectTermsFollow: Hook = {
  name: 'project_terms_follow',
  object: 'psa_project',
  events: ['afterUpdate'],
  priority: 150,
  runAs: 'system',
  description: 'Keep the budget hours of its jobs on the day on which a project is confirmed.',
  handler: followProjectTerms,
  capabilities: ['api.read', 'api.write'],
};

export default [projectTerms, projectTermsFollow];
