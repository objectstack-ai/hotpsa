// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { SeePeopleCost, SeePrice } from '../security/capabilities.js';

/**
 * A day's hours in a timesheet, with the cost and the amount to bill they stand for.
 *
 * A line names its project and date; its timesheet is found or created for it, and the
 * rates are copied once (`time_entry_costing.hook.ts`).
 */
export const TimeEntry = ObjectSchema.create({
  name: 'psa_time_entry',
  label: 'Time Entry',
  pluralLabel: 'Time Entries',
  icon: 'timer',
  color: 'orange',
  description: 'A day\'s hours in a timesheet, and the cost they stand for',

  sharingModel: 'controlled_by_parent',
  nameField: 'entry_date',
  highlightFields: ['psa_project', 'hours', 'is_billable'],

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
      description: 'Filled in for you from the project and the date. Pick one only to book onto a timesheet with another period.',
    }),

    hours: Field.number({
      label: 'Hours',
      group: 'basic',
      required: true,
      scale: 2,
      min: 0.25,
      max: 24,
    }),

    is_billable: Field.boolean({
      label: 'Billable',
      group: 'basic',
      defaultValue: true,
    }),

    notes: Field.textarea({ label: 'Notes', group: 'basic' }),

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
      label: 'Amount to Bill',
      group: 'rates',
      requiredPermissions: [SeePrice.name],
      readonly: true,
    }),

  },

  indexes: [
    { fields: ['psa_timesheet'] },
    { fields: ['psa_project'] },
    { fields: ['owner_id', 'entry_date'] },
    { fields: ['entry_date'] },
  ],

  enable: {
    apiEnabled: true,
    apiMethods: ['get', 'list', 'create', 'update', 'delete'],
  },
});
