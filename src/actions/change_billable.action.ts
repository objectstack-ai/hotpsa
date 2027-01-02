// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Action } from '@objectstack/spec/ui';
import { P } from '@objectstack/spec';

/**
 * *Billable* of a job holds for all its hours, also those so far (rule 4). So whoever changes it reads that first, and can say no. The write is the
 * same as setting the field, as the caller; the form of a job that is there does not offer the field.
 */
const change: Pick<Action, 'objectName' | 'operation' | 'locations' | 'component' | 'refreshAfter'> = {
  objectName: 'psa_project_job',
  operation: 'update',
  locations: ['record_page'],
  component: 'action:menu',
  refreshAfter: true,
};

export const MakeNotBillableAction: Action = {
  ...change,
  name: 'make_not_billable',
  label: 'Make Not Billable',
  icon: 'circle-slash',
  patch: { is_billable: false },
  visible: P`has(record.is_billable) && record.is_billable == true && current_user.can("psa_project_job", "edit")`,
  confirmText: 'This changes all hours on {{ record.name }} so far, approved ones and those on closed days too: none of them is billable any more, and they no longer count in Approved Amount and Submitted Amount of the job and in Billable Labor of the project. The hours keep their price.',
  successMessage: '{{ record.name }} is not billable.',
};

export const MakeBillableAction: Action = {
  ...change,
  name: 'make_billable',
  label: 'Make Billable',
  icon: 'badge-dollar-sign',
  patch: { is_billable: true },
  visible: P`has(record.is_billable) && record.is_billable == false && current_user.can("psa_project_job", "edit")`,
  confirmText: 'This changes all hours on {{ record.name }} so far, approved ones and those on closed days too: they are billable at the price that they were booked at, but for those marked Not Billable, and as long as the project has a billing type that is billable.',
  successMessage: '{{ record.name }} is billable.',
};
