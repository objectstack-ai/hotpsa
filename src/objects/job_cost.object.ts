// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { F, P } from '@objectstack/spec';
import { SeePeopleCost, SeeProjectCost } from '../security/capabilities.js';

/**
 * What tells the cost of a job on a project, one record beside each job, because whoever reads the job may not read this.
 *
 * It stands under the record of cost of the project (`project_cost.object.ts`) and is read by whoever reads that. The app makes it together with
 * the job (`project_job.hook.ts`), and a project accountant alone changes the cost of an hour.
 *
 * The cost of the hours is summed here over the entries of the job, which point to this record (`psa_time_entry.job_cost`). ⛔ A part is never shown
 * as the whole: while one of the entries has no cost, the sum is empty.
 */
export const JobCost = ObjectSchema.create({
  name: 'psa_job_cost',
  label: 'Job Cost',
  pluralLabel: 'Job Costs',
  icon: 'coins',
  color: 'green',
  description: 'What a job on a project costs',

  sharingModel: 'controlled_by_parent',
  // Nobody writes the record of cost of a project, so who reads it and may edit this one does (`project_cost.rights.ts`).
  sharing: { controlledByParent: { writeRequiresMasterRead: true } },
  nameField: 'name',
  highlightFields: ['project_cost', 'psa_project_job', 'approved_cost', 'submitted_cost', 'cost_left', 'budget_cost_rate'],

  fieldGroups: [
    { key: 'basic', label: 'Job Cost', icon: 'coins' },
    { key: 'hours', label: 'Cost of the Hours', icon: 'dollar-sign' },
  ],

  fields: {
    project_cost: Field.masterDetail('psa_project_cost', {
      label: 'Project Margin',
      group: 'basic',
      required: true,
      storage: { notNull: true },
      deleteBehavior: 'cascade',
      uiReadonlyWhen: P`true`,
    }),

    psa_project_job: Field.lookup('psa_project_job', {
      label: 'Job',
      group: 'basic',
      required: true,
      readonly: true,
      deleteBehavior: 'cascade',
    }),

    name: Field.text({
      label: 'Name',
      group: 'basic',
      readonly: true,
      maxLength: 120,
      description: 'The name of the job, copied here.',
    }),

    budget_cost_rate: Field.currency({
      label: 'Cost of an Hour for the Budget',
      group: 'basic',
      requiredPermissions: [SeePeopleCost.name],
      min: 0,
      description: 'The usual cost on the rate card when the job was added. The budget counts with it, and it stays when the rate card changes. The cost of hours that were worked does not come from here.',
    }),

    known_approved_cost: Field.summary({
      label: 'Approved Cost as Far as It Is Known',
      group: 'hours',
      requiredPermissions: [SeeProjectCost.name],
      scale: 2,
      readonly: true,
      hidden: true,
      summaryOperations: { object: 'psa_time_entry', field: 'cost_amount', function: 'sum', relationshipField: 'job_cost', filter: { timesheet_status: 'approved' } },
      description: 'The cost of the approved hours that have one.',
    }),

    approved_without_cost: Field.summary({
      label: 'Approved Entries without a Cost',
      group: 'hours',
      requiredPermissions: [SeeProjectCost.name],
      scale: 0,
      readonly: true,
      hidden: true,
      summaryOperations: { object: 'psa_time_entry', function: 'count', relationshipField: 'job_cost', filter: { timesheet_status: 'approved', cost_source: 'none' } },
      description: 'How many approved entries have no cost, because neither the person nor the job has one.',
    }),

    approved_cost: Field.currency({
      label: 'Approved Cost',
      group: 'hours',
      requiredPermissions: [SeeProjectCost.name],
      readonly: true,
      expression: F`coalesce(record.approved_without_cost, 0) > 0 ? null : coalesce(record.known_approved_cost, 0)`,
      description: 'What the approved hours cost. Empty while one of them has no cost.',
    }),

    known_submitted_cost: Field.summary({
      label: 'Submitted Cost as Far as It Is Known',
      group: 'hours',
      requiredPermissions: [SeeProjectCost.name],
      scale: 2,
      readonly: true,
      hidden: true,
      summaryOperations: { object: 'psa_time_entry', field: 'cost_amount', function: 'sum', relationshipField: 'job_cost', filter: { timesheet_status: 'submitted' } },
      description: 'The cost of the submitted hours that have one.',
    }),

    submitted_without_cost: Field.summary({
      label: 'Submitted Entries without a Cost',
      group: 'hours',
      requiredPermissions: [SeeProjectCost.name],
      scale: 0,
      readonly: true,
      hidden: true,
      summaryOperations: { object: 'psa_time_entry', function: 'count', relationshipField: 'job_cost', filter: { timesheet_status: 'submitted', cost_source: 'none' } },
      description: 'How many submitted entries have no cost, because neither the person nor the job has one.',
    }),

    submitted_cost: Field.currency({
      label: 'Submitted Cost',
      group: 'hours',
      requiredPermissions: [SeeProjectCost.name],
      readonly: true,
      expression: F`coalesce(record.submitted_without_cost, 0) > 0 ? null : coalesce(record.known_submitted_cost, 0)`,
      description: 'What the hours cost that wait for approval. Empty while one of them has no cost.',
    }),

    cost_left: Field.currency({
      label: 'Cost Left',
      group: 'hours',
      requiredPermissions: [SeeProjectCost.name],
      readonly: true,
      description: 'The hours left at the average cost of the approved hours of this job. While none are approved, at the usual cost of the rate card. Empty while that cost, or how many hours are left, is not known.',
    }),

    cost_left_estimated: Field.boolean({
      label: 'Cost Left Is Estimated',
      group: 'hours',
      requiredPermissions: [SeeProjectCost.name],
      readonly: true,
      description: 'Ticked while no hours are approved, so that the cost left comes from the usual cost of the rate card.',
    }),
  },

  indexes: [
    { fields: ['project_cost'] },
    { fields: ['psa_project_job'], unique: 'organization' },
  ],

  enable: {
    trackHistory: true,
    clone: false,
    apiEnabled: true,
    apiMethods: ['get', 'list', 'update'],
  },
});
