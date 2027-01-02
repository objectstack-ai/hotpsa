// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { F, P } from '@objectstack/spec';
import { SeePrice } from '../security/capabilities.js';

/**
 * A job on a project: the capacity in which people work on it, such as architect or consultant. It carries the price.
 *
 * ⛔ Nothing that tells its cost stands here: that is in a record beside it, which fewer people read (`job_cost.object.ts`).
 *
 * An hour takes the price when it is booked (`time_entry_costing.hook.ts`), so another price here leaves the hours so far as they are. *Billable*
 * is another matter: it holds for all hours on the job, also those booked before. So nothing of it is written on the hours: the job sums them, and
 * counts the sum or not. The billing type of the project has the same say when the amounts are read. On a job that is there it is changed with a
 * button that says so and asks first (`change_billable.action.ts`), and not in the form.
 *
 * Every hour is in one of three sums, by the state of its timesheet: approved, submitted, or not submitted (draft, rejected and sent back).
 */
export const ProjectJob = ObjectSchema.create({
  name: 'psa_project_job',
  label: 'Job',
  pluralLabel: 'Jobs',
  icon: 'hard-hat',
  color: 'teal',
  description: 'A job on a project, with its price and its budget of hours',

  sharingModel: 'controlled_by_parent',
  nameField: 'name',
  highlightFields: ['psa_project', 'bill_rate', 'is_billable', 'budget_hours', 'active'],

  fieldGroups: [
    { key: 'basic', label: 'Job', icon: 'hard-hat' },
    { key: 'budget', label: 'Budget', icon: 'gauge' },
    { key: 'work', label: 'Work', icon: 'clock' },
  ],

  relatedLists: [
    { list: 'psa_project_member', columns: ['person', 'responsibility', 'allocation_percent', 'start_date', 'end_date'] },
    { list: 'psa_time_entry', columns: ['entry_date', 'owner_id', 'hours', 'is_billable', 'notes'] },
    { list: 'psa_rate_change', columns: ['created_at', 'rate_before', 'rate_after', 'from_day', 'hours', 'reason', 'changed_by'] },
    '*',
  ],

  fields: {
    psa_project: Field.masterDetail('psa_project', {
      label: 'Project',
      group: 'basic',
      required: true,
      storage: { notNull: true },
      deleteBehavior: 'cascade',
      uiReadonlyWhen: P`has(record.id) && record.id != null`,
    }),

    rate_card: Field.lookup('psa_rate_card', {
      label: 'Rate Card',
      group: 'basic',
      required: true,
      deleteBehavior: 'restrict',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      uiReadonlyWhen: P`has(record.id) && record.id != null`,
      description: 'The job that is sold here. It gives the name and the price, which can both be changed for this project. It cannot be changed later.',
    }),

    name: Field.text({
      label: 'Job',
      group: 'basic',
      maxLength: 120,
      description: 'What the job is called on this project. Left empty, it is the name on the rate card.',
    }),

    bill_rate: Field.currency({
      label: 'Bill Rate',
      group: 'basic',
      requiredPermissions: [SeePrice.name],
      min: 0,
      description: 'What an hour is billed at. Left empty, it is the usual bill rate of the rate card. Another price holds for hours that are booked from then on.',
    }),

    is_billable: Field.boolean({
      label: 'Billable',
      group: 'basic',
      defaultValue: true,
      uiReadonlyWhen: P`has(record.id) && record.id != null`,
      description: 'Whether the customer pays for the hours on this job. To change it later, choose Make Billable or Make Not Billable on the job: that holds for all hours so far too.',
    }),

    active: Field.boolean({
      label: 'Active',
      group: 'basic',
      defaultValue: true,
      description: 'Untick it when nobody is to work on this job any more. What was booked on it stays.',
    }),

    budget_hours: Field.number({
      label: 'Budget Hours',
      group: 'budget',
      scale: 2,
      min: 0,
      description: 'How many hours are planned for this job.',
    }),

    original_budget_hours: Field.number({
      label: 'Original Hours',
      group: 'budget',
      scale: 2,
      readonly: true,
      description: 'The budget hours on the day on which the project was confirmed. A job that was added later has none.',
    }),

    approved_hours: Field.summary({
      label: 'Approved Hours',
      group: 'work',
      scale: 2,
      readonly: true,
      summaryOperations: { object: 'psa_time_entry', field: 'hours', function: 'sum', relationshipField: 'psa_project_job', filter: { timesheet_status: 'approved' } },
      description: 'The hours on approved timesheets, billable or not.',
    }),

    submitted_hours: Field.summary({
      label: 'Submitted Hours',
      group: 'work',
      scale: 2,
      readonly: true,
      summaryOperations: { object: 'psa_time_entry', field: 'hours', function: 'sum', relationshipField: 'psa_project_job', filter: { timesheet_status: 'submitted' } },
      description: 'The hours on timesheets that wait for approval, billable or not.',
    }),

    not_submitted_hours: Field.summary({
      label: 'Not Submitted',
      group: 'work',
      scale: 2,
      readonly: true,
      summaryOperations: {
        object: 'psa_time_entry',
        field: 'hours',
        function: 'sum',
        relationshipField: 'psa_project_job',
        filter: { timesheet_status: { $in: ['draft', 'rejected'] } },
      },
      description: 'The hours on timesheets that are a draft, or were rejected or sent back. They count nowhere until they are submitted.',
    }),

    approved_at_price: Field.summary({
      label: 'Approved at Bill Rates',
      group: 'work',
      requiredPermissions: [SeePrice.name],
      scale: 2,
      readonly: true,
      hidden: true,
      summaryOperations: {
        object: 'psa_time_entry',
        field: 'bill_amount',
        function: 'sum',
        relationshipField: 'psa_project_job',
        filter: { timesheet_status: 'approved', not_billable: false },
      },
      description: 'The approved hours at their prices, whether the job is billable or not.',
    }),

    // Stored, because the project sums it.
    approved_when_billable: Field.currency({
      label: 'Approved on a Billable Job',
      group: 'work',
      requiredPermissions: [SeePrice.name],
      readonly: true,
      hidden: true,
      expression: F`record.is_billable == true ? coalesce(record.approved_at_price, 0) : 0`,
      description: 'The approved hours at their prices, whatever the billing type of the project. Nothing while the job is not billable.',
    }),

    approved_amount: Field.formula({
      label: 'Approved Amount',
      group: 'work',
      returnType: 'currency',
      requiredPermissions: [SeePrice.name],
      expression: F`record.psa_project.billing_type != null && record.psa_project.billing_type != "non_billable" ? coalesce(record.approved_when_billable, 0) : 0`,
      description: 'The approved hours at their prices, without those marked Not Billable. Nothing while the job or the project is not billable.',
    }),

    submitted_at_price: Field.summary({
      label: 'Submitted at Bill Rates',
      group: 'work',
      requiredPermissions: [SeePrice.name],
      scale: 2,
      readonly: true,
      hidden: true,
      summaryOperations: {
        object: 'psa_time_entry',
        field: 'bill_amount',
        function: 'sum',
        relationshipField: 'psa_project_job',
        filter: { timesheet_status: 'submitted', not_billable: false },
      },
      description: 'The submitted hours at their prices, whether the job is billable or not.',
    }),

    submitted_amount: Field.formula({
      label: 'Submitted Amount',
      group: 'work',
      returnType: 'currency',
      requiredPermissions: [SeePrice.name],
      expression: F`record.is_billable == true && record.psa_project.billing_type != null && record.psa_project.billing_type != "non_billable" ? coalesce(record.submitted_at_price, 0) : 0`,
      description: 'The submitted hours at their prices, without those marked Not Billable. Nothing while the job or the project is not billable.',
    }),
  },

  indexes: [
    { fields: ['psa_project'] },
    { fields: ['rate_card'] },
  ],

  enable: {
    apiEnabled: true,
    apiMethods: ['get', 'list', 'create', 'update', 'delete'],
  },
});
