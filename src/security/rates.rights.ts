// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { FULL, READ } from './_levels.js';

/**
 * What each of the sets may do with rate cards, and with the prices that were put right. Those Correct Rate alone writes, and a team member has no right to them. A delivery lead keeps the prices on them. Only Finance adds or deletes
 * one, because the usual cost on it stays closed to the others.
 */
export const RATE_RIGHTS = {
  member: {
    psa_rate_card: READ,
  },
  manager: {
    psa_rate_change: READ,
    psa_rate_card: READ,
  },
  lead: {
    psa_rate_change: READ,
    psa_rate_card: { ...READ, allowEdit: true, writeScope: 'org' as const },
  },
  finance: {
    psa_rate_change: READ,
    psa_rate_card: { ...FULL, viewAllRecords: true, modifyAllRecords: true },
  },
};
