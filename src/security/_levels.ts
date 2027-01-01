// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

/** The levels of access the rights are written in. */
const NONE = { allowCreate: false, allowRead: false, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false };
export const READ = { ...NONE, allowRead: true };
export const WRITE = { ...READ, allowCreate: true, allowEdit: true };
export const FULL = { ...WRITE, allowDelete: true };
export const OWN = { readScope: 'own' as const };
