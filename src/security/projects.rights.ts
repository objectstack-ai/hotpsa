// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import { FULL, OWN, READ, WRITE } from './_levels.js';

/** What each of the sets may do with projects and their staffing. */
export const PROJECT_RIGHTS = {
  member: {
    psa_project: { ...READ, ...OWN },
    psa_project_member: READ,
  },
  manager: {
    psa_project: { ...WRITE, ...OWN, allowTransfer: true },
    psa_project_member: FULL,
  },
  lead: {
    psa_project: { ...WRITE, viewAllRecords: true, allowTransfer: true },
    psa_project_member: FULL,
  },
  finance: {
    psa_project: { ...READ, viewAllRecords: true },
    psa_project_member: READ,
  },
};
