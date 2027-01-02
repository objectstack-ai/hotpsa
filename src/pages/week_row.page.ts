// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { P } from '@objectstack/spec';
import { definePage } from '@objectstack/spec/ui';

/** One row of My Week as a form with its seven days: how a phone fills it in. */
export const WeekRowPage = definePage({
  name: 'week_row',
  label: 'Hours of a Job',
  type: 'record',
  object: 'psa_week_row',
  kind: 'slotted',
  isDefault: true,
  slots: {
    details: [
      {
        type: 'object-form',
        visibleWhen: P`record.status != "submitted" && record.status != "approved"`,
        properties: {
          objectName: 'psa_week_row', mode: 'edit', recordId: '${record.id}', columns: 1, layout: 'horizontal',
          fields: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'],
          submitText: 'Save', showCancel: false,
          submitBehavior: { kind: 'redirect', url: '/apps/app.objectstack.hotpsa/psa_person_week/record/{{record.psa_person_week}}' },
        },
      },
      {
        type: 'record:details',
        visibleWhen: P`record.status == "submitted" || record.status == "approved"`,
        properties: { sections: [{ name: 'days', label: 'Hours', columns: 1, fields: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] }] },
      },
      { type: 'record:details', properties: { sections: [{ name: 'state', label: 'State', columns: 1, fields: ['total', 'weekly_hours', 'status', 'reason'] }] } },
    ],
  },
});
