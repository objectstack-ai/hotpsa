// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook } from '@objectstack/spec/data';

/**
 * The row of the settings is never deleted. Where the app is installed into a server, the platform takes everything that the app
 * brought for sample data: clearing that would open all closed time, and nobody could close it again.
 */
const settingsKeep: Hook = {
  name: 'settings_keep',
  object: 'psa_settings',
  events: ['beforeDelete'],
  priority: 50,
  refusals: {
    RECORD_LOCKED: { message: 'The settings are kept, so that closed time stays closed. Everything else of the sample data can be cleared.', status: 409 },
  },
  description: 'Keep the settings, also when the sample data is cleared.',
  handler: async () => {
    throw Object.assign(new Error(), { code: 'RECORD_LOCKED' });
  },
};

export default settingsKeep;
