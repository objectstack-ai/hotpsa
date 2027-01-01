// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { DemoStaff } from '@objectstack/spec/system';

/**
 * Made-up people. `pnpm dev` gives each an account that signs in with the password of the development administrator. No build holds them.
 * The sample rows name them by `name`.
 */
export const demoStaff: DemoStaff[] = [
  { name: 'Greta Holm', email: 'greta@hotpsa.example', position: 'psa_delivery_lead' },
  { name: 'Farah Nasser', email: 'farah@hotpsa.example', position: 'psa_finance' },
  { name: 'Priya Raman', email: 'priya@hotpsa.example', position: 'psa_project_manager' },
  { name: 'Marcus Feld', email: 'marcus@hotpsa.example', position: 'psa_project_manager' },
  { name: 'Anna Lindqvist', email: 'anna@hotpsa.example', position: 'psa_team_member' },
  { name: 'Elena Costa', email: 'elena@hotpsa.example', position: 'psa_team_member' },
  { name: 'Tom Becker', email: 'tom@hotpsa.example', position: 'psa_team_member' },
  { name: 'Yuki Sato', email: 'yuki@hotpsa.example', position: 'psa_team_member' },
];

/** Whom to sign in as first: printed when the server starts. */
export const devLogins = [
  { email: 'priya@hotpsa.example', label: 'manages projects; timesheets wait for approval' },
  { email: 'anna@hotpsa.example', label: 'books hours' },
  { email: 'greta@hotpsa.example', label: 'directs all projects' },
  { email: 'farah@hotpsa.example', label: 'sees cost and margin' },
];
