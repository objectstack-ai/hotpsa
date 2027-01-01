// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { F } from '@objectstack/spec';
import { SeeProjectCost } from '../security/capabilities.js';

/**
 * What tells the cost of a project, one record beside each project, because whoever reads the project may not read this.
 *
 * It belongs to no one, so nobody reads it as the one who made it. It is shared with the project's manager and with the project directors
 * (`src/sharing/project_cost.sharing.ts`), and the permission sets let each of them read it only while Finance has ticked *Sees Cost* on
 * them (`src/security/project_cost.access.ts`).
 *
 * Nobody writes it. `name` and `project_manager` are copies, kept by `project_cost.hook.ts`; `actual_labor_cost` sums the approved timesheets.
 */
export const ProjectCost = ObjectSchema.create({
  name: 'psa_project_cost',
  label: 'Project Margin',
  pluralLabel: 'Project Margins',
  icon: 'chart-line',
  color: 'green',
  description: 'What a project has cost so far, and its margin',

  sharingModel: 'private',
  userActions: { transfer: false },
  nameField: 'name',
  highlightFields: ['psa_project', 'project_manager', 'actual_labor_cost', 'gross_margin', 'gross_margin_percent'],

  fieldGroups: [
    { key: 'basic', label: 'Project', icon: 'briefcase' },
    { key: 'financials', label: 'Cost and Margin', icon: 'dollar-sign' },
  ],

  fields: {
    owner_id: Field.lookup('sys_user', {
      label: 'Owner',
      system: true,
      readonly: true,
      hidden: true,
      description: 'Always empty.',
    }),

    name: Field.text({
      label: 'Name',
      group: 'basic',
      readonly: true,
      maxLength: 200,
      description: 'The name of the project, copied here.',
    }),

    psa_project: Field.lookup('psa_project', {
      label: 'Project',
      group: 'basic',
      required: true,
      readonly: true,
      deleteBehavior: 'cascade',
    }),

    project_manager: Field.lookup('sys_user', {
      label: 'Project Manager',
      group: 'basic',
      readonly: true,
      description: 'Who manages the project, copied here.',
    }),

    checked_on: Field.date({
      label: 'Checked On',
      group: 'basic',
      readonly: true,
      // Otherwise every night would be a line in the history of every project.
      fieldHistory: false,
      description: 'The day for which the nightly run last went over this record.',
    }),

    actual_labor_cost: Field.summary({
      label: 'Labor Cost',
      group: 'financials',
      requiredPermissions: [SeeProjectCost.name],
      scale: 2,
      readonly: true,
      summaryOperations: {
        object: 'psa_timesheet',
        field: 'total_cost',
        function: 'sum',
        relationshipField: 'project_cost',
        filter: { status: 'approved' },
      },
    }),

    gross_margin: Field.formula({
      label: 'Gross Margin',
      group: 'financials',
      requiredPermissions: [SeeProjectCost.name],
      returnType: 'currency',
      scale: 2,
      expression: F`coalesce(record.psa_project.planned_revenue, 0) - coalesce(record.actual_labor_cost, 0)`,
    }),

    gross_margin_percent: Field.formula({
      label: 'Gross Margin %',
      group: 'financials',
      requiredPermissions: [SeeProjectCost.name],
      returnType: 'percent',
      max: 100,
      scale: 1,
      percentDisplay: 'plain',
      expression: F`coalesce(record.psa_project.planned_revenue, 0) > 0 ? (record.psa_project.planned_revenue - coalesce(record.actual_labor_cost, 0)) * 100 / record.psa_project.planned_revenue : null`,
    }),
  },

  indexes: [
    { fields: ['psa_project'], unique: 'organization' },
    { fields: ['project_manager'] },
  ],

  enable: {
    trackHistory: true,
    clone: false,
    apiEnabled: true,
    apiMethods: ['get', 'list'],
  },
});
