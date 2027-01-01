// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Action } from '@objectstack/spec/ui';
import { P } from '@objectstack/spec';

/**
 * Create a timesheet for somebody else: the same write, as the caller, as New Timesheet, whose form
 * has no person. Only who may create records for others finds it: the administrators
 * of the platform, not those of an organization alone.
 */
export const CreateTimesheetForAction: Action = {
  name: 'create_timesheet_for',
  label: 'New Timesheet for Somebody Else',
  objectName: 'psa_timesheet',
  icon: 'user-plus',
  type: 'api',
  method: 'POST',
  target: '/api/v1/data/psa_timesheet',
  locations: ['list'],
  visible: P`"platform_admin" in current_user.positions`,
  description: 'Add their hours on it afterwards. The person submits it, and somebody else approves it.',
  params: [
    { field: 'owner_id', required: true },
    { field: 'psa_project', required: true },
    { field: 'period_start', required: true },
    { field: 'period_end', required: true },
  ],
  submitText: 'Create',
  successMessage: 'Timesheet created. Add the hours to it.',
  onSuccess: { navigate: '/apps/app.objectstack.hotpsa/psa_timesheet/record/${result.id}' },
};
