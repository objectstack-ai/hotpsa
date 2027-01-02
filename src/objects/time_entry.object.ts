// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { F, P } from '@objectstack/spec';
import { SUBMISSION_STATUS_OPTIONS } from './_options.js';
import { SeePeopleCost, SeePrice } from '../security/capabilities.js';

/**
 * A day's hours in a timesheet, with the cost and the amount they stand for.
 *
 * A line names its project, its job there and its date; its timesheet is found or created for it. Cost and price are
 * copied when it is first saved, and again when its project, job or date changes (`time_entry_costing.hook.ts`).
 *
 * The person says that an hour is not billable (`not_billable`). Whether it is, `is_billable` works out when it is read: the billing type of the
 * project and the job have a say too, as they are now. So a change of either writes no hours, however many there are: the job sums the approved
 * hours that are not marked, counts the sum only while it is billable itself, and the project adds up its jobs the same way.
 */
export const TimeEntry = ObjectSchema.create({
  name: 'psa_time_entry',
  label: 'Time Entry',
  pluralLabel: 'Time Entries',
  icon: 'timer',
  color: 'orange',
  description: 'A day\'s hours in a timesheet, and the cost they stand for',

  sharingModel: 'controlled_by_parent',
  // In My Week an entry is made by typing hours: the list of notes there, whose `record` is a week, has no button for a new one.
  userActions: { create: { visibleWhen: P`!has(record.week_start)` } },
  nameField: 'entry_date',
  highlightFields: ['psa_project', 'psa_project_job', 'hours', 'is_billable'],

  fieldGroups: [
    { key: 'basic', label: 'Time Entry', icon: 'timer' },
    { key: 'rates', label: 'Cost and Billing', icon: 'dollar-sign', collapse: 'collapsed' },
  ],

  fields: {
    psa_project: Field.lookup('psa_project', {
      label: 'Project',
      group: 'basic',
      description: 'The project the hours are for. On a new line, the timesheet for this project and week is found or created for you.',
    }),

    psa_project_job: Field.lookup('psa_project_job', {
      label: 'Job',
      group: 'basic',
      deleteBehavior: 'restrict',
      dependsOn: ['psa_project'],
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      description: 'The job the hours are for. Filled in for you when you are on one job of the project. With several, choose one of yours.',
    }),

    entry_date: Field.date({
      label: 'Date',
      group: 'basic',
      required: true,
      description: 'The day the hours were worked.',
    }),

    psa_timesheet: Field.masterDetail('psa_timesheet', {
      label: 'Timesheet',
      group: 'basic',
      required: false,
      storage: { notNull: true },
      deleteBehavior: 'cascade',
      description: 'Filled in for you from the project and the date. Pick one only to enter hours on a timesheet that you created for somebody else.',
    }),

    hours: Field.number({
      label: 'Hours',
      group: 'basic',
      required: true,
      scale: 2,
      min: 0.25,
      max: 24,
    }),

    not_billable: Field.boolean({
      label: 'Not Billable',
      group: 'basic',
      defaultValue: false,
      description: 'Tick it when the customer does not pay for these hours, although they pay for the job.',
    }),

    is_billable: Field.formula({
      label: 'Billable',
      group: 'basic',
      returnType: 'boolean',
      expression: F`record.not_billable != true && record.psa_project_job.is_billable == true && record.psa_project.billing_type != null && record.psa_project.billing_type != "non_billable"`,
      description: 'Whether the customer pays for these hours: the billing type of the project, the job and the hours themselves all have to say so.',
    }),

    timesheet_status: Field.select({
      label: 'Timesheet Status',
      group: 'basic',
      readonly: true,
      hidden: true,
      options: SUBMISSION_STATUS_OPTIONS,
      description: 'The state of the timesheet, copied here so that a job can sum its approved hours.',
    }),

    notes: Field.textarea({ label: 'Notes', group: 'basic' }),

    /**
     * One entry for each person, job and day, kept by the unique index below, also when two servers save at once. `time_entry_once.hook.ts` writes it and
     * says it in a sentence first. ⛔ It is empty for what may stand there more than once: hours without a job, and the corrections of #19.
     */
    once_key: Field.text({
      label: 'Person, Job and Day',
      group: 'basic',
      readonly: true,
      hidden: true,
      maxLength: 200,
      description: 'Filled in by the app, so that the hours of a person on a job and a day stand in one time entry.',
    }),

    psa_person_week: Field.lookup('psa_person_week', {
      label: 'Week of the Person',
      group: 'basic',
      readonly: true,
      hidden: true,
      deleteBehavior: 'set_null',
      relatedList: false,
      description: 'Filled in by the app, so that the page of a week finds its hours. Empty for a correction.',
    }),

    job_line: Field.formula({
      label: 'Project and Job',
      returnType: 'text',
      group: 'basic',
      expression: F`coalesce(record.psa_project.name, "") + " · " + coalesce(record.psa_project_job.name, "")`,
    }),

    cost_source: Field.select({
      label: 'Cost Comes From',
      group: 'rates',
      requiredPermissions: [SeePeopleCost.name],
      readonly: true,
      options: [
        { value: 'person', label: 'Person', color: 'green' },
        { value: 'usual', label: 'Usual Cost', color: 'blue' },
        { value: 'none', label: 'None', color: 'red' },
      ],
      description: 'Person: what the person costs on that day. Usual Cost: that of the job, from its rate card. None: neither is known, so the hours have no cost.',
    }),

    cost_rate: Field.currency({
      label: 'Cost Rate (per hour)',
      group: 'rates',
      requiredPermissions: [SeePeopleCost.name],
      readonly: true,
    }),

    cost_amount: Field.currency({
      label: 'Cost',
      group: 'rates',
      requiredPermissions: [SeePeopleCost.name],
      readonly: true,
    }),

    bill_rate: Field.currency({
      label: 'Bill Rate (per hour)',
      group: 'rates',
      requiredPermissions: [SeePrice.name],
      readonly: true,
    }),

    bill_amount: Field.currency({
      label: 'Amount at Bill Rate',
      group: 'rates',
      requiredPermissions: [SeePrice.name],
      readonly: true,
    }),

  },

  indexes: [
    { fields: ['psa_timesheet'] },
    { fields: ['psa_project'] },
    { fields: ['psa_project_job'] },
    { fields: ['owner_id', 'entry_date'] },
    { fields: ['entry_date'] },
    { fields: ['once_key'], unique: 'organization' },
  ],

  enable: {
    apiEnabled: true,
    apiMethods: ['get', 'list', 'create', 'update', 'delete', 'bulk'],
  },
});
