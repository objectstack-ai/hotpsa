// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Action } from '@objectstack/spec/ui';
import { P } from '@objectstack/spec';

/**
 * Enter the hours left of a job. A dialog of its own, because each booking changes the job, and a form that is open then meets a conflict. The write is
 * that of the field, as the caller: who may edit the job. What is done at that moment, `project_job_estimate` takes once the project is held.
 */
export const EstimateHoursLeftAction: Action = {
  name: 'estimate_hours_left',
  label: 'Estimate Hours Left',
  objectName: 'psa_project_job',
  icon: 'hourglass',
  operation: 'update',
  locations: ['record'],
  visible: P`current_user.can("psa_project_job", "edit")`,
  description: 'How many hours does {{ record.name }} still need from now on? Hours that are submitted later come out of it by themselves. Enter 0 if nothing is left.',
  params: [{ field: 'hours_left', required: true, helpText: 'From now on, without the hours that are approved or submitted already.' }],
  preflight: {
    read: { url: '/api/v1/data/psa_project_job/${ctx.recordId}' },
    path: 'record',
    fields: [
      { path: 'budget_hours', label: 'Budget Hours', format: 'text' },
      { path: 'approved_hours', label: 'Approved Hours', format: 'text' },
      { path: 'submitted_hours', label: 'Submitted Hours', format: 'text' },
      { path: 'not_submitted_hours', label: 'Not Submitted', format: 'text' },
      { path: 'hours_left', label: 'Hours Left So Far', format: 'text' },
    ],
  },
  submitText: 'Save Estimate',
  successMessage: 'The hours left of {{ record.name }} are saved.',
  refreshAfter: true,
};
