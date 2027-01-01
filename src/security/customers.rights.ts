// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import { FULL, READ, WRITE } from './_levels.js';

/** What each of the sets may do with customers and their contacts. */
export const CUSTOMER_RIGHTS = {
  member: {
    psa_customer: READ,
    psa_contact: READ,
  },
  manager: {
    psa_customer: WRITE,
    psa_contact: FULL,
  },
  lead: {
    psa_customer: { ...FULL, viewAllRecords: true, modifyAllRecords: true },
    psa_contact: FULL,
  },
  finance: {
    psa_customer: READ,
    psa_contact: READ,
  },
};
