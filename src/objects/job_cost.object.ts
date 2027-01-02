// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { P } from '@objectstack/spec';
import { SeePeopleCost } from '../security/capabilities.js';

/**
 * What tells the cost of a job on a project, one record beside each job, because whoever reads the job may not read this.
 *
 * It stands under the record of cost of the project (`project_cost.object.ts`) and is read by whoever reads that. The app makes it together with
 * the job (`project_job.hook.ts`), and a project accountant alone changes the cost of an hour.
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
  highlightFields: ['project_cost', 'psa_project_job', 'budget_cost_rate'],

  fieldGroups: [
    { key: 'basic', label: 'Job Cost', icon: 'coins' },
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
