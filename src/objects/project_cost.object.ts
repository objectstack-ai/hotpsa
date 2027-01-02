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
 * Nobody writes it. `name` and `project_manager` are copies, kept by `project_cost.hook.ts`; `known_labor_cost` sums the approved timesheets.
 *
 * ⛔ A part is never shown as the whole: while an approved or submitted entry has no cost, the record says *Cost Incomplete*, and cost and margin
 * are empty (rule 24 of `docs/phases/02/design.md`).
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
  highlightFields: ['psa_project', 'project_manager', 'cost_incomplete', 'actual_labor_cost', 'gross_margin', 'gross_margin_percent'],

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

    known_labor_cost: Field.summary({
      label: 'Labor Cost as Far as It Is Known',
      group: 'financials',
      requiredPermissions: [SeeProjectCost.name],
      scale: 2,
      readonly: true,
      hidden: true,
      description: 'The cost of the approved timesheets whose cost is complete.',
      summaryOperations: {
        object: 'psa_timesheet',
        field: 'total_cost',
        function: 'sum',
        relationshipField: 'project_cost',
        filter: { status: 'approved' },
      },
    }),

    entries_without_cost: Field.summary({
      label: 'Entries without a Cost',
      group: 'financials',
      requiredPermissions: [SeeProjectCost.name],
      scale: 0,
      readonly: true,
      hidden: true,
      description: 'How many approved or submitted entries have no cost.',
      summaryOperations: {
        object: 'psa_timesheet',
        field: 'entries_without_cost',
        function: 'sum',
        relationshipField: 'project_cost',
        filter: { status: { $in: ['submitted', 'approved'] } },
      },
    }),

    cost_incomplete: Field.boolean({
      label: 'Cost Incomplete',
      group: 'financials',
      requiredPermissions: [SeeProjectCost.name],
      readonly: true,
      expression: F`coalesce(record.entries_without_cost, 0) > 0`,
      description: 'Ticked while submitted or approved hours have no cost, because neither the person nor the job has one. Cost and margin are empty while it is ticked.',
    }),

    actual_labor_cost: Field.currency({
      label: 'Labor Cost',
      group: 'financials',
      requiredPermissions: [SeeProjectCost.name],
      readonly: true,
      expression: F`coalesce(record.entries_without_cost, 0) > 0 ? null : coalesce(record.known_labor_cost, 0)`,
      description: 'The cost of the approved hours. Empty while the cost is incomplete.',
    }),

    gross_margin: Field.formula({
      label: 'Gross Margin',
      group: 'financials',
      requiredPermissions: [SeeProjectCost.name],
      returnType: 'currency',
      scale: 2,
      expression: F`coalesce(record.entries_without_cost, 0) > 0 ? null : coalesce(record.psa_project.planned_revenue, 0) - coalesce(record.actual_labor_cost, 0)`,
    }),

    gross_margin_percent: Field.formula({
      label: 'Gross Margin %',
      group: 'financials',
      requiredPermissions: [SeeProjectCost.name],
      returnType: 'percent',
      max: 100,
      scale: 1,
      percentDisplay: 'plain',
      expression: F`coalesce(record.entries_without_cost, 0) == 0 && coalesce(record.psa_project.planned_revenue, 0) > 0 ? (record.psa_project.planned_revenue - coalesce(record.actual_labor_cost, 0)) * 100 / record.psa_project.planned_revenue : null`,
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
