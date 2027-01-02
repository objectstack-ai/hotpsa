// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { F, P } from '@objectstack/spec';
import { SUBMISSION_STATUS_OPTIONS } from './_options.js';
import { SeePeopleCost, SeePrice } from '../security/capabilities.js';

/**
 * One person's hours on one project for one week, from Monday to Sunday, submitted and approved as a unit.
 * Only an approved timesheet counts toward the project's cost.
 */
export const Timesheet = ObjectSchema.create({
  name: 'psa_timesheet',
  label: 'Timesheet',
  pluralLabel: 'Timesheets',
  icon: 'clock',
  color: 'orange',
  actionLayout: { record: { pinned: ['submit_timesheet', 'send_back'] } },
  description: 'One person\'s hours on one project for one week, approved as a unit',

  sharingModel: 'private',
  userActions: { transfer: false },
  nameField: 'name',
  highlightFields: ['psa_project', 'period_start', 'status', 'total_hours'],

  fieldGroups: [
    { key: 'basic',  label: 'Timesheet', icon: 'clock' },
    { key: 'totals', label: 'Totals',    icon: 'sigma' },
  ],

  relatedLists: [
    { list: 'psa_time_entry', columns: ['entry_date', 'psa_project_job', 'hours', 'is_billable', 'notes', 'cost_amount'] },
    '*',
  ],

  fields: {
    owner_id: Field.lookup('sys_user', {
      label: 'Person',
      group: 'basic',
      system: true,
      readonly: false,
      trackHistory: true,
    }),

    name: Field.text({
      label: 'Timesheet',
      group: 'basic',
      maxLength: 200,
    }),

    psa_project: Field.lookup('psa_project', {
      label: 'Project',
      group: 'basic',
      required: true,
    }),

    project_cost: Field.lookup('psa_project_cost', {
      label: 'Project Margin',
      group: 'basic',
      requiredPermissions: [SeePeopleCost.name],
      readonly: true,
      hidden: true,
      description: "The project's record of cost, which sums the approved timesheets.",
    }),

    // `timesheet_period.hook.ts` makes these the Monday and the Sunday of one week, and refuses a change.
    period_start: Field.date({
      label: 'Period Start',
      group: 'basic',
      required: true,
      uiReadonlyWhen: P`has(record.id) && record.id != null`,
      description: 'A timesheet is always a whole week. Choose any day of the week, and it runs from Monday to Sunday.',
    }),
    period_end: Field.date({
      label: 'Period End',
      group: 'basic',
      required: false,
      storage: { notNull: true },
      uiReadonly: true,
      description: 'The Sunday of the week. Filled in for you.',
    }),

    status: Field.select({
      label: 'Status',
      group: 'basic',
      required: true,
      trackHistory: true,
      options: SUBMISSION_STATUS_OPTIONS.map((o) => (o.value === 'draft' ? { ...o, default: true } : o)),
    }),

    approver: Field.lookup('sys_user', {
      label: 'Approver',
      group: 'basic',
      readonly: true,
      description: 'The project manager when it was submitted. Empty when a project director is asked instead.',
    }),

    entered_by: Field.lookup('sys_user', {
      label: 'Entered By',
      group: 'basic',
      readonly: true,
      description: 'Who created this timesheet. Neither they nor the person whose hours these are can approve it.',
    }),

    sent_back_reason: Field.textarea({
      label: 'Why It Was Sent Back',
      group: 'basic',
      readonly: true,
      trackHistory: true,
      maxLength: 1000,
      description: 'Written by who sent the approved timesheet back. Empty again once it is submitted.',
    }),

    total_hours: Field.summary({
      label: 'Total Hours',
      group: 'totals',
      scale: 2,
      readonly: true,
      summaryOperations: { object: 'psa_time_entry', field: 'hours', function: 'sum', relationshipField: 'psa_timesheet' },
    }),

    not_billable_hours: Field.summary({
      label: 'Not Billable Hours',
      group: 'totals',
      scale: 2,
      readonly: true,
      description: 'The hours that are marked Not Billable.',
      summaryOperations: {
        object: 'psa_time_entry',
        field: 'hours',
        function: 'sum',
        relationshipField: 'psa_timesheet',
        filter: { not_billable: true },
      },
    }),

    known_cost: Field.summary({
      label: 'Cost as Far as It Is Known',
      group: 'totals',
      requiredPermissions: [SeePeopleCost.name],
      scale: 2,
      readonly: true,
      hidden: true,
      currencyConfig: { currencyMode: 'dynamic' },
      description: 'The cost of the entries that have one.',
      summaryOperations: { object: 'psa_time_entry', field: 'cost_amount', function: 'sum', relationshipField: 'psa_timesheet' },
    }),

    entries_without_cost: Field.summary({
      label: 'Entries without a Cost',
      group: 'totals',
      requiredPermissions: [SeePeopleCost.name],
      scale: 0,
      readonly: true,
      hidden: true,
      description: 'How many entries have no cost, because neither the person nor the job has one.',
      summaryOperations: { object: 'psa_time_entry', function: 'count', relationshipField: 'psa_timesheet', filter: { cost_source: 'none' } },
    }),

    total_cost: Field.currency({
      label: 'Total Cost',
      group: 'totals',
      requiredPermissions: [SeePeopleCost.name],
      readonly: true,
      description: 'Empty while an entry has no cost, because a part is not the whole.',
      expression: F`coalesce(record.entries_without_cost, 0) > 0 ? null : coalesce(record.known_cost, 0)`,
    }),

    total_bill_amount: Field.summary({
      label: 'Amount at Bill Rates',
      group: 'totals',
      requiredPermissions: [SeePrice.name],
      scale: 2,
      readonly: true,
      currencyConfig: { currencyMode: 'dynamic' },
      description: 'The hours at the prices of their jobs, without those marked Not Billable. Whether the customer pays is up to the project and the job.',
      summaryOperations: {
        object: 'psa_time_entry',
        field: 'bill_amount',
        function: 'sum',
        relationshipField: 'psa_timesheet',
        filter: { not_billable: false },
      },
    }),

    notes: Field.textarea({ label: 'Notes', group: 'basic' }),
  },

  validations: [
    {
      name: 'timesheet_status_progression',
      type: 'state_machine',
      severity: 'error',
      message: 'This status change is not allowed. A timesheet moves Draft → Submitted → Approved or Rejected; a rejected one is corrected and submitted again, and an approved one that is sent back is a Draft again.',
      field: 'status',
      initialStates: ['draft', 'submitted'],
      transitions: {
        draft: ['submitted'],
        submitted: ['approved', 'rejected', 'draft'],
        approved: ['draft'], // through Send Back alone: `timesheet_send_back.hook.ts`
        rejected: ['submitted', 'draft'],
      },
    },
  ],

  indexes: [
    { fields: ['owner_id'] },
    { fields: ['psa_project'] },
    { fields: ['status'] },
    { fields: ['period_start'] },
    { fields: ['owner_id', 'psa_project', 'period_start'], unique: 'organization' },
  ],

  enable: {
    trackHistory: true,
    apiEnabled: true,
    apiMethods: ['get', 'list', 'create', 'update', 'delete'],
  },
});
