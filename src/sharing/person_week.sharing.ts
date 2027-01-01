// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { P } from '@objectstack/spec';

/**
 * Who reaches the week of somebody else: whoever manages an active project that the person is on, and the delivery leads.
 * Both can say that there was nothing to book. The rest of the row nobody writes.
 */
export const PersonWeekManagerSharingRule = {
  name: 'person_week_manager_edit',
  label: 'Weeks of People — Project Managers',
  object: 'psa_person_week',
  type: 'criteria' as const,
  condition: P`record.id != ""`,
  accessLevel: 'edit' as const,
  sharedWith: { type: 'field' as const, value: 'managers' },
};

export const PersonWeekLeadSharingRule = {
  name: 'person_week_lead_edit',
  label: 'Weeks of People — Project Director',
  object: 'psa_person_week',
  type: 'criteria' as const,
  condition: P`record.id != ""`,
  accessLevel: 'edit' as const,
  sharedWith: { type: 'position' as const, value: 'psa_delivery_lead' },
};
