// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook } from '@objectstack/spec/data';
import { costTimeEntry } from '../logic/time_entry_costing.js';

/**
 * `time_entry_costing` (as the system, since the person may not read the cost rate) copies
 * the price of the job and what the hour costs (`src/logic/person_cost.ts`), keeps the amounts, and holds the entry to its timesheet: an
 * entry is saved before the week is submitted, and is in it, or it is refused. Which job it is: `src/logic/time_entry_job.ts`.
 */
const timeEntryCosting: Hook = {
  name: 'time_entry_costing',
  object: 'psa_time_entry',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete', 'beforeRestore', 'afterRestore'],
  priority: 100,
  runAs: 'system',
  refusals: {
    RECORD_LOCKED: {
      message: 'This timesheet has been submitted, so its hours cannot change. To correct them, recall it from its approval.',
      status: 409,
      params: ['project'],
      reasons: {
        approved: { message: 'This timesheet has been approved, so its hours stay as they are.' },
        project_closed: { message: '{{project}} is Closed, so no hours can be booked on it. Book them on an open project.' },
        project_cancelled: { message: '{{project}} is Cancelled, so no hours can be booked on it. Book them on an open project.' },
        job_gone: { message: 'The job of these hours has been deleted, so they cannot be restored. Enter them again on another job.' },
        restored: { message: 'The timesheet of these hours now has another person, project or period, so they cannot be restored to it. Enter them again where they belong.' },
      },
    },
    CONCURRENT_UPDATE: {
      message: 'This time entry has just been changed somewhere else. Load it again, and repeat your change if it is still needed.',
      status: 409,
      reasons: {
        timesheet: { message: 'The timesheet for these hours has just been changed somewhere else, so they were not saved. Save them again.' },
      },
    },
    VALIDATION_FAILED: {
      message: 'The date {{day}} is outside this timesheet\'s period ({{from}} – {{to}}).',
      status: 400,
      params: ['day', 'from', 'to', 'project', 'jobs'],
      reasons: {
        no_job: { message: 'Hours on "{{project}}" are booked on a job, and the person of these hours is on none there. Ask the project manager to put them on a job.' },
        choose_job: { message: 'There are several jobs for these hours on "{{project}}": {{jobs}}. Choose one under Job.' },
        not_their_job: { message: 'The person of these hours is not on this job. On "{{project}}" they can book on: {{jobs}}. Choose one of these, or ask the project manager to put them on the other one.' },
        project: { message: 'The project must be this timesheet\'s project.' },
      },
    },
    FORBIDDEN: {
      message: 'Hours can only be booked by people staffed on the project. Ask its project manager to add you.',
      status: 403,
      params: ['project'],
      reasons: {
        named: { message: 'Hours can only be booked by people staffed on the project "{{project}}". Ask its project manager to add you.' },
        not_in_people: { message: 'The person of these hours is not in People yet, so nobody can book hours for them. Ask a project director or a project accountant to add them there.' },
        not_theirs: { message: 'Hours are entered and changed only by the person who worked them.' },
        keeps_their_own: { message: 'Only the person and whoever created a timesheet enter and change its hours. Ask them, or choose New Timesheet for Somebody Else under My Timesheets, and add the hours there. Somebody else then approves it.' },
        stays: { message: 'Hours move only to a timesheet of the same person that the same user created. Delete this entry, and enter the hours again where they belong.' },
      },
    },
  },
  description: 'Find the job of the hours, copy its price and what the person costs on that day, keep cost and amount to bill, and keep entries inside an open timesheet.',
  handler: costTimeEntry,
  capabilities: ['api.read', 'api.write'],
};

export default timeEntryCosting;
