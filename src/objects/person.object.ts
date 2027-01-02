// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { P } from '@objectstack/spec';

/**
 * Somebody who works in the company: their hours a week, and whether Finance lets them see cost.
 *
 * It belongs to no one, so there is no owner. Delivery leads and Finance keep it, and `src/security` closes everything
 * but the name and the usual job to the others. Nobody is deleted here: who leaves is made inactive.
 */
export const Person = ObjectSchema.create({
  name: 'psa_person',
  label: 'Person',
  pluralLabel: 'People',
  icon: 'user',
  color: 'purple',
  description: 'Somebody who works in the company, with their hours a week',

  ownership: 'org',
  sharingModel: 'public_read_write',
  // Who sees the cost of projects, as `src/security/project_cost.access.ts` asks for it on each read.
  membershipKeys: {
    psa_cost_readers: { userField: 'user', valueField: 'organization_id', filter: 'sees_cost == true && active == true' },
  },
  nameField: 'name',
  highlightFields: ['user', 'usual_job', 'weekly_hours', 'active', 'sees_cost'],

  fieldGroups: [
    { key: 'basic', label: 'Person', icon: 'user' },
  ],

  fields: {
    name: Field.text({
      label: 'Name',
      group: 'basic',
      readonly: true,
      maxLength: 255,
      description: 'The name of the user, copied here each time this person is saved.',
    }),

    user: Field.lookup('sys_user', {
      label: 'User',
      group: 'basic',
      required: true,
      deleteBehavior: 'restrict',
      uiReadonlyWhen: P`has(record.id) && record.id != null`,
      description: 'The account this person signs in with. It cannot be changed later.',
    }),

    usual_job: Field.lookup('psa_rate_card', {
      label: 'Usual Job',
      group: 'basic',
      deleteBehavior: 'restrict',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      description: 'What this person usually works as. On a project they are put on a job of that project.',
    }),

    weekly_hours: Field.number({
      label: 'Hours a Week',
      group: 'basic',
      required: true,
      scale: 2,
      min: 0,
      max: 168,
      defaultValue: 40,
    }),

    active: Field.boolean({
      label: 'Active',
      group: 'basic',
      defaultValue: true,
      trackHistory: true,
      description: 'Untick it when somebody leaves. What they booked stays. Nobody changes it on their own entry.',
    }),

    sees_cost: Field.boolean({
      label: 'Sees Cost',
      group: 'basic',
      defaultValue: false,
      trackHistory: true,
      description:
        'Lets a project manager see the cost and the margin of the projects they manage, and a project director those of every project. Set by a project accountant only. Whoever sees the cost of a project can work out what a person costs, at once where one person alone does a job.',
    }),
  },

  validations: [
    {
      name: 'person_user_fixed',
      type: 'script',
      severity: 'error',
      message: 'The user of a person cannot be changed. Make this person inactive, and add the other user as a person of their own.',
      condition: P`previous != null && previous.user != record.user`,
    },
  ],

  indexes: [
    { fields: ['user'], unique: 'organization' },
  ],

  enable: {
    trackHistory: true,
    clone: false, // a copy of somebody who sees cost would see it too
    apiEnabled: true,
    apiMethods: ['get', 'list', 'create', 'update'],
  },
});
