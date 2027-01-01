// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import { FULL, READ } from './_levels.js';

/**
 * What each of the sets may do with rate cards. A delivery lead keeps the prices on them. Only Finance adds or deletes
 * one, because each carries a cost that the others may not see.
 */
export const RATE_RIGHTS = {
  member: {
    psa_rate_card: READ,
  },
  manager: {
    psa_rate_card: READ,
  },
  lead: {
    psa_rate_card: { ...READ, allowEdit: true, writeScope: 'org' as const },
  },
  finance: {
    psa_rate_card: { ...FULL, viewAllRecords: true, modifyAllRecords: true },
  },
};
