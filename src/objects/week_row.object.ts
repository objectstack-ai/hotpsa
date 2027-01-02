// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { FillInWeek } from '../security/capabilities.js';
import { SUBMISSION_STATUS_OPTIONS } from './_options.js';

const day = (label: string) => Field.text({ label, group: 'days', maxLength: 20 });

/**
 * One line of My Week: one job of one person in one week, with its seven days as they are typed. It is a copy of the time entries, for typing. The
 * entries stay the truth: what is typed becomes entries through their own rules (`week_row.hook.ts`), and whatever else changes an entry writes the
 * row again (`src/logic/week_rows.ts`).
 *
 * ⛔ The days are text. A column of numbers reads `1,5` as 15 without a word.
 *
 * ⛔ Nobody but the person finds it, administrators included: without a position they lack the capability that it asks for, and with one
 * `WEEK_ROW_POLICY` in `src/security/time.rights.ts` narrows them to their own. An `access` of `private` here would undo that: on
 * such an object the platform passes an administrator by every policy. The audit log of the platform, which administrators alone read, keeps
 * each change of a row, as it keeps those of the time entries.
 */
export const WeekRow = ObjectSchema.create({
  name: 'psa_week_row',
  label: 'Row of My Week',
  pluralLabel: 'Rows of My Week',
  icon: 'table',
  color: 'orange',
  description: 'The hours of one job in the week of a person, for typing',

  sharingModel: 'private',
  requiredPermissions: [FillInWeek.name],
  userActions: { transfer: false },
  nameField: 'name',
  highlightFields: ['psa_project', 'psa_project_job', 'total', 'status'],

  fieldGroups: [
    { key: 'basic', label: 'Job', icon: 'briefcase' },
    { key: 'days', label: 'Hours', icon: 'clock' },
  ],

  fields: {
    name: Field.text({
      label: 'Project and Job',
      group: 'basic',
      readonly: true,
      maxLength: 255,
      description: 'Copied here, so that it is still readable when the person is no longer on the project.',
    }),

    psa_person_week: Field.masterDetail('psa_person_week', {
      label: 'Week',
      group: 'basic',
      required: true,
      readonly: true,
      storage: { notNull: true },
      deleteBehavior: 'cascade',
      relatedList: false, // The grid of #21 shows them. A list beside the week would tell a manager that there is nothing.
    }),

    week_start: Field.date({ label: 'Week From', group: 'basic', required: true, readonly: true, description: 'The Monday of the week.' }),

    // ⛔ Not `cascade`, and not required: who deletes a project may delete no row of somebody else, and would be refused. The rows go with the staffing.
    psa_project: Field.lookup('psa_project', { label: 'Project', group: 'basic', readonly: true, deleteBehavior: 'set_null', relatedList: false }),

    psa_project_job: Field.lookup('psa_project_job', { label: 'Job', group: 'basic', readonly: true, deleteBehavior: 'set_null', relatedList: false }),

    monday: day('Mon'),
    tuesday: day('Tue'),
    wednesday: day('Wed'),
    thursday: day('Thu'),
    friday: day('Fri'),
    saturday: day('Sat'),
    sunday: day('Sun'),

    total: Field.number({ label: 'Total', group: 'days', readonly: true, scale: 2, description: 'The hours of the seven days, once they are saved.' }),

    // ⛔ A copy, and here alone: a team member and a project manager do not read this of *People*, and nobody else reads these rows.
    weekly_hours: Field.number({ label: 'Hours a Week', group: 'basic', readonly: true, hidden: true, scale: 2, description: 'What is agreed for the person in People. It stops nobody from submitting.' }),

    status: Field.select({
      label: 'Status',
      group: 'basic',
      readonly: true,
      options: SUBMISSION_STATUS_OPTIONS,
      description: 'The state of the timesheet for this project and week. Hours that are submitted or approved cannot be typed in.',
    }),

    reason: Field.textarea({
      label: 'Why It Came Back',
      group: 'basic',
      readonly: true,
      maxLength: 1000,
      description: 'What the approver wrote when the timesheet was rejected or sent back.',
    }),
  },

  indexes: [
    { fields: ['psa_person_week', 'psa_project_job'], unique: 'organization' },
    { fields: ['owner_id', 'week_start'] },
    { fields: ['psa_project'] },
    { fields: ['psa_project_job'] },
  ],

  // What was typed stands in the history of the entries.
  enable: {
    activities: false,
    feeds: false,
    clone: false,
    apiEnabled: true,
    apiMethods: ['get', 'list', 'update', 'bulk'],
  },
});
