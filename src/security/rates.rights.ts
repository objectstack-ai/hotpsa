// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import { FULL, READ } from './_levels.js';

/** What each of the three sets may do with rate cards. */
export const RATE_RIGHTS = {
  member: {
    psa_rate_card: READ,
  },
  manager: {
    psa_rate_card: READ,
  },
  lead: {
    psa_rate_card: { ...FULL, viewAllRecords: true, modifyAllRecords: true },
  },
};
