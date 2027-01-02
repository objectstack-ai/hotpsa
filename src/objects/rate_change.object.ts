// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { SeePrice } from '../security/capabilities.js';

/**
 * What one run of *Correct Rate* did (rule 3 of `docs/phases/02/design.md`): the wrong price, the right one, why, by whom, and how many hours took it.
 *
 * ⛔ Written by that action alone (`src/logic/correct_rate.ts`): nobody has a right to add, change or delete one, and no route offers it.
 *
 * It stands under the project, so whoever reaches the project and sees prices reads it. A team member has no right to it at all. The reason is closed
 * like a price, because people write prices into it.
 */
export const RateChange = ObjectSchema.create({
  name: 'psa_rate_change',
  label: 'Rate Change',
  pluralLabel: 'Rate Changes',
  icon: 'receipt',
  color: 'green',
  description: 'A wrongly typed bill rate that was put right, and the hours that took the right one',

  sharingModel: 'controlled_by_parent',
  nameField: 'name',
  highlightFields: ['psa_project', 'rate_before', 'rate_after', 'hours'],

  fieldGroups: [
    { key: 'basic', label: 'Rate Change', icon: 'receipt' },
  ],

  fields: {
    psa_project: Field.masterDetail('psa_project', {
      label: 'Project',
      group: 'basic',
      required: true,
      storage: { notNull: true },
      deleteBehavior: 'cascade',
    }),

    psa_project_job: Field.lookup('psa_project_job', {
      label: 'Job',
      group: 'basic',
      readonly: true,
      deleteBehavior: 'set_null',
    }),

    name: Field.text({
      label: 'Name of the Job',
      group: 'basic',
      readonly: true,
      maxLength: 120,
      description: 'What the job was called then.',
    }),

    rate_before: Field.currency({
      label: 'Wrong Price',
      group: 'basic',
      requiredPermissions: [SeePrice.name],
      readonly: true,
      min: 0,
      description: 'What an hour was billed at by mistake.',
    }),

    rate_after: Field.currency({
      label: 'Right Price',
      group: 'basic',
      requiredPermissions: [SeePrice.name],
      readonly: true,
      min: 0,
      description: 'What an hour is billed at instead.',
    }),

    from_day: Field.date({
      label: 'From',
      group: 'basic',
      readonly: true,
      description: 'Hours before this day were left out. Empty when none were.',
    }),

    reason: Field.textarea({
      label: 'Reason',
      group: 'basic',
      requiredPermissions: [SeePrice.name],
      readonly: true,
    }),

    changed_by: Field.lookup('sys_user', {
      label: 'Changed By',
      group: 'basic',
      readonly: true,
    }),

    entries: Field.number({
      label: 'Time Entries',
      group: 'basic',
      scale: 0,
      readonly: true,
      description: 'How many time entries took the right price.',
    }),

    hours: Field.number({
      label: 'Hours',
      group: 'basic',
      scale: 2,
      readonly: true,
      description: 'The hours on these time entries.',
    }),
  },

  indexes: [
    { fields: ['psa_project'] },
    { fields: ['psa_project_job'] },
  ],

  enable: {
    clone: false,
    apiEnabled: true,
    apiMethods: ['get', 'list'],
  },
});
