// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Action } from '@objectstack/spec/ui';
import { P } from '@objectstack/spec';
import { openMyWeek } from '../logic/my_week.js';
import { FillInWeek } from '../security/capabilities.js';
import { checkWeekByHand } from '../logic/check_week.js';

/**
 * Opens the week in which today is, with the rows as they are now. It answers `id`, `week_start` and how many weeks it `made`.
 * *My Week* in the menu is this action, and so is the button on *My Weeks*.
 */
export const MyWeekAction: Action = {
  name: 'my_week',
  label: 'Open This Week',
  objectName: 'psa_person_week',
  icon: 'calendar-check',
  type: 'script',
  locations: ['list'],
  requiredPermissions: [FillInWeek.name],
  description: 'Makes the weeks that are still missing for you, and brings this one up to date.',
  refusals: {
    FORBIDDEN: { message: 'You are not active in People, so there are no weeks to fill in. Ask a project director or a project accountant.', status: 403 },
    RECORD_LOCKED: { message: 'Time is closed through the end of this week, so there is nothing to fill in. A project accountant can open it again.', status: 409 },
  },
  handler: openMyWeek,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  onSuccess: { navigate: '/apps/app.objectstack.hotpsa/psa_person_week/record/${result.id}' },
};

/** The week is submitted by `submit_week.flow.ts`, as the person, so each timesheet passes every rule of a submission. */
export const SubmitWeekAction: Action = {
  name: 'submit_week',
  label: 'Submit Week',
  objectName: 'psa_person_week',
  icon: 'send',
  type: 'flow',
  target: 'submit_week',
  locations: ['record'],
  variant: 'primary',
  requiredPermissions: [FillInWeek.name],
  visible: P`record.owner_id == current_user.id && record.all_submitted != true && record.nothing_to_book != true`,
  resultDialog: {
    title: 'Submit Week',
    acknowledge: 'Close',
    fields: [
      { path: 'output.nothing', label: 'Nothing Was Submitted', format: 'table', columns: [{ path: 'reason', label: 'Why' }] },
      { path: 'output.submitted', label: 'Submitted', format: 'table', columns: [{ path: 'project', label: 'Project' }] },
      { path: 'output.refused', label: 'Not Submitted', format: 'table', columns: [{ path: 'project', label: 'Project' }, { path: 'reason', label: 'Why' }] },
    ],
  },
  refreshAfter: true,
};

/** Say that there was nothing to book: the same write, as the caller, as ticking the field. `person_week_state` refuses whoever may not: a project accountant reads all weeks, and has the buttons on their own alone. */
export const NothingToBookAction: Action = {
  name: 'nothing_to_book',
  label: 'Nothing to Book',
  objectName: 'psa_person_week',
  icon: 'calendar-off',
  operation: 'update',
  patch: { nothing_to_book: true },
  locations: ['record'],
  visible: P`record.nothing_to_book != true && record.all_submitted != true && (record.owner_id == current_user.id || current_user.positions.exists(p, p in
    ["psa_project_manager", "psa_delivery_lead", "platform_admin"]))`,
  confirmText: 'Was there nothing to book for {{ record.name }} in this week, on any project?',
  successMessage: 'Nothing to book for {{ record.name }} in this week.',
  refreshAfter: true,
};

export const SomethingToBookAction: Action = {
  name: 'something_to_book',
  label: 'There Is Something to Book',
  objectName: 'psa_person_week',
  icon: 'calendar-plus',
  operation: 'update',
  patch: { nothing_to_book: false },
  locations: ['record'],
  visible: P`record.nothing_to_book == true && (record.owner_id == current_user.id || current_user.positions.exists(p, p in
    ["psa_project_manager", "psa_delivery_lead", "platform_admin"]))`,
  successMessage: 'Hours of {{ record.name }} are asked for again.',
  refreshAfter: true,
};

/** The run of Monday, started by hand: after a Monday on which no server ran, or to try it. Who was asked already is not asked again. */
export const RemindForWeekAction: Action = {
  name: 'remind_for_week',
  label: 'Ask for a Week',
  objectName: 'psa_person_week',
  icon: 'bell-ring',
  type: 'script',
  locations: ['list'],
  requiredPermissions: ['manage_platform_settings'],
  visible: P`"platform_admin" in current_user.positions`,
  description: 'This happens by itself on Monday at 9. Start it by hand if no server ran on that day. It reminds everybody who has not submitted the hours of the week before, once. A week in which every day is closed is not asked for. In a large company it stops before everybody was asked and says how many are left: start it again then.',
  params: [{ name: 'monday', label: 'Monday after the Week', type: 'date', required: true }],
  submitText: 'Ask',
  refusals: {
    VALIDATION_FAILED: { message: 'Choose a Monday that is not in the future. The week before it is asked for.', status: 400 },
    RECORD_LOCKED: {
      message: 'Time is closed through {{closed}}, so hours of that week can no longer be entered, and nobody is asked for them any more. What was entered before can still be submitted. To ask for it, have a project accountant open days of that week again.',
      status: 409,
      params: ['closed'],
    },
  },
  handler: checkWeekByHand,
  capabilities: ['api.read', 'api.write', 'api.transaction', 'log'],
  timeoutMs: 30_000,
  successMessage: 'People asked: {{ result.asked }}. Still to be asked: {{ result.left }}.',
  refreshAfter: true,
};
