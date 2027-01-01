// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import { READ, WRITE } from './_levels.js';

/** What each of the sets may do with people. Nobody deletes one: who leaves is made inactive. */
export const PEOPLE_RIGHTS = {
  member: {
    psa_person: READ,
  },
  manager: {
    psa_person: READ,
  },
  lead: {
    psa_person: WRITE,
  },
  finance: {
    psa_person: WRITE,
  },
};
