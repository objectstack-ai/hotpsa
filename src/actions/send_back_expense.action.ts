// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Action } from '@objectstack/spec/ui';
import { P } from '@objectstack/spec';
import { sendBackExpense } from '../logic/send_back.js';

/**
 * Send an approved expense back to Draft, with a reason, as `send_back.action.ts` does with a timesheet. Of the approved expenses of others a project
 * manager reads only those of the projects that they manage now, so the button asks for no more than the position.
 */
export const SendBackExpenseAction: Action = {
  name: 'send_back_expense',
  label: 'Send Back',
  objectName: 'psa_expense',
  icon: 'undo-2',
  type: 'script',
  locations: ['record'],
  visible: P`has(record.status) && record.status == "approved"
    && has(record.owner_id) && record.owner_id != current_user.id
    && current_user.positions.exists(p, p in ["psa_project_manager", "psa_delivery_lead", "platform_admin", "org_owner", "org_admin"])`,
  description: 'The expense goes back to Draft, until its person corrects it and it is approved again. The person is told why.',
  params: [
    { name: 'reason', label: 'Reason', type: 'textarea', required: true },
  ],
  submitText: 'Send Back',
  refusals: {
    VALIDATION_FAILED: {
      message: 'Say why you send it back.',
      status: 400,
      reasons: {
        long: { message: 'The reason is longer than 1,000 characters. Say it in fewer words.' },
      },
    },
    FORBIDDEN: {
      message: 'Only the project\'s manager or a project director sends this expense back.',
      status: 403,
      reasons: {
        own: { message: 'Nobody sends back their own expense. Ask a project director.' },
      },
    },
    RECORD_LOCKED: {
      message: 'Time is closed through {{closed}}, and this expense is of {{day}}, so it stays approved. A project accountant can open that day again.',
      status: 409,
      params: ['closed', 'day'],
      reasons: {
        project: { message: 'The project is Closed or Cancelled and takes no expenses any more, so this one stays approved.' },
        status: { message: 'Only an approved expense is sent back. Load the page again to see what became of this one.' },
      },
    },
  },
  handler: sendBackExpense,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  successMessage: '{{ record.name }} is back in Draft.',
  refreshAfter: true,
};
