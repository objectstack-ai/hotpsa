// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Action } from '@objectstack/spec/ui';

/** For an administrator alone: the flow asks for the same capability. */
export const RunNightlyAction: Action = {
  name: 'run_nightly',
  label: 'Run the Nightly Run Now',
  objectName: 'psa_project_cost',
  icon: 'refresh-cw',
  type: 'flow',
  target: 'nightly_by_hand',
  locations: ['list'],
  requiredPermissions: ['setup.write'],
  refreshAfter: true,
};
