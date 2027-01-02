// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { SeePeopleCost } from '../security/capabilities.js';

/**
 * What an hour of a person costs from a day on. It holds until the next one of the same person begins (rule 2 of `docs/phases/02/design.md`).
 *
 * Hours take it when they are booked (`time_entry_costing.hook.ts`). ⛔ Nothing here writes hours: changing or deleting a cost leaves them as they are.
 *
 * It belongs to no one, and of the positions only Finance has any right to it (`src/security/people.rights.ts`).
 */
export const PersonCost = ObjectSchema.create({
  name: 'psa_person_cost',
  label: 'Cost of a Person',
  pluralLabel: 'Cost of People',
  icon: 'hand-coins',
  color: 'green',
  description: 'What an hour of a person costs, from a day on',

  ownership: 'org',
  sharingModel: 'public_read_write',
  nameField: 'valid_from',
  highlightFields: ['person', 'valid_from', 'cost_rate'],

  fieldGroups: [
    { key: 'basic', label: 'Cost', icon: 'hand-coins' },
  ],

  fields: {
    person: Field.lookup('psa_person', {
      label: 'Person',
      group: 'basic',
      required: true,
      deleteBehavior: 'restrict',
    }),

    valid_from: Field.date({
      label: 'Valid From',
      group: 'basic',
      required: true,
      description: 'The first day on which an hour costs this. It holds until the day on which the next cost of this person begins.',
    }),

    cost_rate: Field.currency({
      label: 'Cost of an Hour',
      group: 'basic',
      requiredPermissions: [SeePeopleCost.name],
      required: true,
      min: 0,
      trackHistory: true,
      description: 'Hours that are booked from now on take it, when they were worked on or after that day. Hours that are booked already keep the cost they have.',
    }),
  },

  indexes: [
    { fields: ['person', 'valid_from'], unique: 'organization' },
  ],

  enable: {
    trackHistory: true,
    clone: false,
    apiEnabled: true,
    apiMethods: ['get', 'list', 'create', 'update', 'delete'],
  },
});
