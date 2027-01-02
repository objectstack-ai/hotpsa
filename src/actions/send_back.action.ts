// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Action } from '@objectstack/spec/ui';
import { P } from '@objectstack/spec';
import { sendBackTimesheet } from '../logic/send_back.js';

/**
 * Send an approved timesheet back to Draft, with a reason, while none of its hours is on a closed day and its project is not over:
 * on a Closed one it could never be submitted again. By who may approve it now:
 * the project's manager or a project director, and with neither left an administrator. Never by the person whose hours they are, or
 * who entered them. A project manager reads of others only the approved timesheets of the projects that they manage now, so the button asks for no more
 * than the position. Who is a project accountant too reads them all, and is refused on a project that they do not manage.
 *
 * ⛔ It holds the timesheet, then the project, then the settings: the order that `time_entry_closed_day.hook.ts` names. So time is not closed, and
 * the project gets no other manager, between the look and the write.
 */
export const SendBackAction: Action = {
  name: 'send_back',
  label: 'Send Back',
  objectName: 'psa_timesheet',
  icon: 'undo-2',
  type: 'script',
  locations: ['record'],
  visible: P`has(record.status) && record.status == "approved"
    && has(record.owner_id) && record.owner_id != current_user.id
    && (!has(record.entered_by) || record.entered_by != current_user.id)
    && current_user.positions.exists(p, p in ["psa_project_manager", "psa_delivery_lead", "platform_admin", "org_owner", "org_admin"])`,
  description: 'The timesheet goes back to Draft, and its hours no longer count until it is approved again. The person is told why.',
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
      message: 'Only the project\'s manager or a project director sends this timesheet back.',
      status: 403,
      reasons: {
        own: { message: 'Nobody sends back their own hours, or those that they entered for somebody else. Ask a project director.' },
      },
    },
    RECORD_LOCKED: {
      message: 'Time is closed through {{closed}}, and this timesheet has hours on {{day}}, so it stays approved. A project accountant can open that day again.',
      status: 409,
      params: ['closed', 'day'],
      reasons: {
        project: { message: 'The project is Closed or Cancelled and takes no timesheets any more, so this one stays approved.' },
        status: { message: 'Only an approved timesheet is sent back. Load the page again to see what became of this one.' },
      },
    },
  },
  handler: sendBackTimesheet,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  successMessage: 'Timesheet {{ record.name }} is back in Draft.',
  refreshAfter: true,
};
