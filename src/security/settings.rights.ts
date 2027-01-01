// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { READ } from './_levels.js';

/** What each of the sets may do with the settings of the company: there is one row, which nobody adds or deletes. */
export const SETTINGS_RIGHTS = {
  member: {
    psa_settings: READ,
  },
  manager: {
    psa_settings: READ,
  },
  lead: {
    psa_settings: READ,
  },
  finance: {
    psa_settings: { ...READ, allowEdit: true },
  },
};
