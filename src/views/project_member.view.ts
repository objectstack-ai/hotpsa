// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import { defineView } from '@objectstack/spec/ui';

/**
 * Staffing, grouped by project, and the rows with no rate card (booked at zero cost).
 */
export const ProjectMemberViews = defineView({
  list: {
    type: 'grid',
    name: 'all_project_members',
    label: 'All Project Members',
    userActions: { editInline: true },
    data: { provider: 'object', object: 'psa_project_member' },
    columns: [
      { field: 'person', width: 180, link: true, pinned: 'left' },
      { field: 'psa_project', width: 240 },
      { field: 'responsibility', width: 160 },
      { field: 'rate_card', width: 180 },
      { field: 'allocation_percent', width: 120, align: 'right' },
      { field: 'start_date', width: 120 },
      { field: 'end_date', width: 120 },
      { field: 'is_billable', width: 100, align: 'center' },
    ],
    grouping: { fields: [{ field: 'psa_project', order: 'asc', collapsed: false }] },
    sort: [{ field: 'person_name', order: 'asc' }],
    pagination: { pageSize: 50 },
  },

  listViews: {
    no_rate_card: {
      name: 'no_rate_card',
      type: 'grid',
      label: 'No Rate Card',
      userActions: { editInline: true },
      data: { provider: 'object', object: 'psa_project_member' },
      columns: [
        { field: 'person', width: 180, link: true, pinned: 'left' },
        { field: 'psa_project', width: 240 },
        { field: 'responsibility', width: 160 },
        { field: 'rate_card', width: 180 },
        { field: 'start_date', width: 120 },
        { field: 'end_date', width: 120 },
        { field: 'is_billable', width: 100, align: 'center' },
      ],
      filter: [{ field: 'rate_card', operator: 'is_empty' }],
      grouping: { fields: [{ field: 'psa_project', order: 'asc', collapsed: false }] },
      sort: [{ field: 'person_name', order: 'asc' }],
      pagination: { pageSize: 50 },
      emptyState: {
        title: 'Nobody without a rate card to show',
        message: 'This list holds the people staffed without a rate card.',
      },
    },
  },
});
