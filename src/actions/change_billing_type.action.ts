// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Action } from '@objectstack/spec/ui';
import { P } from '@objectstack/spec';

/**
 * The billing type of a project decides for all its hours, also those so far, whether the customer pays for them (rule 4). So whoever changes it reads
 * that first, and can say no. The write is the same as setting the field, as the caller; the form of a project that is there does not offer the field.
 */
export const ChangeBillingTypeAction: Action = {
  name: 'change_billing_type',
  label: 'Change Billing Type',
  objectName: 'psa_project',
  icon: 'receipt',
  operation: 'update',
  locations: ['record_page'],
  component: 'action:menu',
  visible: P`current_user.can("psa_project", "edit")`,
  description: 'This changes all hours on {{ record.name }} so far, approved ones and those on closed days too. On a non-billable project the customer pays for none of them. On any other they pay for the hours on billable jobs, but for those marked Not Billable. The hours keep their price.',
  params: [{ field: 'billing_type', required: true, defaultFromRow: true, helpText: 'How the customer pays for the work from now on, and for the hours so far.' }],
  submitText: 'Change Billing Type',
  successMessage: 'The billing type of {{ record.name }} is changed.',
  refreshAfter: true,
};
