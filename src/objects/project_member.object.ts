// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { P } from '@objectstack/spec';
import { PROJECT_RESPONSIBILITY_OPTIONS } from './_options.js';

/**
 * One person staffed on a project: with what responsibility, at which rate card, for how long.
 */
export const ProjectMember = ObjectSchema.create({
  name: 'psa_project_member',
  label: 'Project Member',
  pluralLabel: 'Project Members',
  icon: 'user-plus',
  color: 'teal',
  description: 'A person staffed on a project, with a responsibility, at a rate card',

  sharingModel: 'controlled_by_parent',
  nameField: 'person_name',
  searchableFields: ['person_name'],
  highlightFields: ['responsibility', 'rate_card', 'allocation_percent', 'end_date'],

  fieldGroups: [
    { key: 'basic', label: 'Staffing', icon: 'user-plus' },
  ],

  fields: {
    psa_project: Field.masterDetail('psa_project', {
      label: 'Project',
      group: 'basic',
      required: true,
      storage: { notNull: true },
      deleteBehavior: 'cascade',
    }),

    person: Field.lookup('sys_user', {
      label: 'Person',
      group: 'basic',
      required: true,
    }),

    person_name: Field.text({
      label: 'Person Name',
      group: 'basic',
      readonly: true,
      maxLength: 255,
      description: "The person's name, kept in step with the user record. It names this staffing row.",
    }),

    responsibility: Field.select({
      label: 'Responsibility',
      group: 'basic',
      required: true,
      options: PROJECT_RESPONSIBILITY_OPTIONS.map((o) => (o.value === 'consultant' ? { ...o, default: true } : o)),
    }),

    rate_card: Field.lookup('psa_rate_card', {
      label: 'Rate Card',
      group: 'basic',
      description: 'The cost and bill rate this person\'s hours on this project are counted at. Hours booked while this is empty count as no cost and nothing to bill.',
    }),

    allocation_percent: Field.percent({
      label: 'Allocation',
      group: 'basic',
      min: 0,
      max: 100,
    }),

    start_date: Field.date({ label: 'Start Date', group: 'basic' }),
    end_date: Field.date({ label: 'End Date', group: 'basic' }),

    is_billable: Field.boolean({
      label: 'Billable',
      group: 'basic',
      defaultValue: true,
      description: 'Whether this person\'s hours on this project are billed to the customer.',
    }),
  },

  validations: [
    {
      name: 'project_member_dates',
      type: 'script',
      severity: 'error',
      message: 'End Date must be on or after Start Date.',
      condition: P`has(record.start_date) && record.start_date != null && has(record.end_date) && record.end_date != null && record.end_date < record.start_date`,
    },
  ],

  indexes: [
    { fields: ['psa_project'] },
    { fields: ['person'] },
    { fields: ['rate_card'] },
  ],

  enable: {
    apiEnabled: true,
    apiMethods: ['get', 'list', 'create', 'update', 'delete'],
  },
});
