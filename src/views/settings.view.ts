// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { defineView } from '@objectstack/spec/ui';

/** The one row of settings. The menu opens it directly. */
export const SettingsViews = defineView({
  list: {
    type: 'grid',
    name: 'settings',
    label: 'Settings',
    data: { provider: 'object', object: 'psa_settings' },
    columns: [
      { field: 'name', width: 200, link: true },
      { field: 'closed_through', width: 200 },
      { field: 'estimate_old_after', width: 240, align: 'right' },
    ],
  },
});
