// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { SeePeopleCost, SeePrice } from '../security/capabilities.js';

/**
 * A job that the company sells, with its usual price and its usual cost of an hour.
 *
 * A project takes the price over when the job is added to it (`project_job.hook.ts`), and an hour keeps what it was booked at.
 * So editing a card changes neither.
 */
export const RateCard = ObjectSchema.create({
  name: 'psa_rate_card',
  label: 'Rate Card',
  pluralLabel: 'Rate Cards',
  icon: 'badge-dollar-sign',
  color: 'green',
  description: 'A job, with its usual price and its usual cost of an hour',

  sharingModel: 'public_read',
  userActions: { transfer: false },
  nameField: 'name',
  highlightFields: ['bill_rate', 'cost_rate', 'active'],

  fieldGroups: [
    { key: 'basic', label: 'Rate Card', icon: 'badge-dollar-sign' },
    { key: 'rates', label: 'Rates', icon: 'dollar-sign' },
  ],

  relatedLists: [
    { list: 'psa_project_job', columns: ['psa_project', 'name', 'bill_rate', 'is_billable', 'active'] },
    '*',
  ],

  fields: {
    owner_id: Field.lookup('sys_user', {
      label: 'Owner',
      group: 'basic',
      system: true,
      readonly: false,
    }),

    name: Field.text({
      label: 'Job',
      group: 'basic',
      required: true,
      maxLength: 120,
      description: 'For example "Senior Consultant".',
    }),

    bill_rate: Field.currency({
      label: 'Usual Bill Rate',
      group: 'rates',
      requiredPermissions: [SeePrice.name],
      required: true,
      min: 0,
      description: 'What an hour is usually billed at. A project can bill the job at another price.',
    }),

    cost_rate: Field.currency({
      label: 'Usual Cost',
      group: 'rates',
      requiredPermissions: [SeePeopleCost.name],
      min: 0,
      description: 'What an hour usually costs the company. While it is empty, hours on this job have no cost, which is not the same as a cost of zero.',
    }),

    active: Field.boolean({
      label: 'Active',
      group: 'basic',
      defaultValue: true,
      description: 'Untick it when the job is no longer sold. It can then be added to no further project. Projects that have it keep it.',
    }),
  },

  enable: {
    apiEnabled: true,
    apiMethods: ['get', 'list', 'create', 'update', 'delete'],
  },
});
