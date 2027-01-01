// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import { defineView } from '@objectstack/spec/ui';

/** Contacts. */
export const ContactViews = defineView({
  list: {
    type: 'grid',
    name: 'all_contacts',
    label: 'All Contacts',
    data: { provider: 'object', object: 'psa_contact' },
    columns: [
      { field: 'name', width: 220, link: true, pinned: 'left' },
      { field: 'psa_customer', width: 240 },
      { field: 'job_title', width: 180 },
      { field: 'email', width: 220 },
      { field: 'phone', width: 160 },
    ],
    sort: [{ field: 'name', order: 'asc' }],
    pagination: { pageSize: 50 },
  },
});
