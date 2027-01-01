// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { F, P, cel } from '@objectstack/spec';
import { PROJECT_BILLING_TYPE_OPTIONS, PROJECT_KIND_OPTIONS, PROJECT_STATUS_OPTIONS } from './_options.js';
import { SeePeopleCost, SeePrice } from '../security/capabilities.js';

/**
 * A piece of work the delivery team runs for a customer, or internally.
 *
 * Cost and margin are never typed: they sum the APPROVED timesheets, whose entries
 * carry the rates copied from the rate card when the hours were written.
 *
 * Who manages a project and who is on it stands in the staffing rows. `project_manager` and
 * `team_members` are copies of it, kept by `project_member.hook.ts`; the sharing rules read them.
 * Choosing a manager here writes the staffing (`project_staffing.hook.ts`), and the copy follows.
 *
 * `showOnCreate: false` keeps the form of a new project to what is known on the first day.
 */
export const Project = ObjectSchema.create({
  name: 'psa_project',
  label: 'Project',
  pluralLabel: 'Projects',
  icon: 'briefcase',
  color: 'teal',
  description: 'A customer engagement the delivery team runs, with its staffing, time, cost and margin',

  sharingModel: 'private',
  nameField: 'name',
  highlightFields: ['psa_customer', 'kind', 'status', 'project_manager', 'planned_revenue', 'gross_margin'],

  fieldGroups: [
    { key: 'identity',   label: 'Project',     icon: 'briefcase' },
    { key: 'plan',       label: 'Plan',        icon: 'calendar' },
    { key: 'financials', label: 'Financials',  icon: 'dollar-sign' },
    { key: 'team',       label: 'Team',        icon: 'users', collapse: 'collapsed' },
  ],

  relatedLists: [
    { list: 'psa_project_member', columns: ['person', 'responsibility', 'rate_card', 'allocation_percent', 'start_date', 'end_date', 'is_billable'] },
    { list: 'psa_timesheet', columns: ['name', 'owner_id', 'period_start', 'period_end', 'status', 'total_hours', 'total_cost'] },
    { list: 'psa_time_entry', columns: ['entry_date', 'hours', 'is_billable', 'notes'] },
    { list: 'psa_project', columns: ['project_number', 'name', 'kind', 'status'] },
    '*',
  ],

  fields: {
    owner_id: Field.lookup('sys_user', {
      label: 'Project Owner',
      group: 'team',
      system: true,
      readonly: false,
      showOnCreate: false,
      trackHistory: true,
    }),

    project_number: Field.autonumber({
      label: 'Project Number',
      group: 'identity',
      format: 'PRJ-{00000}',
    }),

    name: Field.text({
      label: 'Project Name',
      group: 'identity',
      required: true,
      maxLength: 200,
    }),

    kind: Field.select({
      label: 'Kind',
      group: 'identity',
      required: true,
      options: PROJECT_KIND_OPTIONS.map((o) => (o.value === 'delivery' ? { ...o, default: true } : o)),
    }),

    psa_customer: Field.lookup('psa_customer', {
      label: 'Customer',
      group: 'identity',
      requiredWhen: P`!has(record.kind) || record.kind != "internal"`,
      description: 'Who the work is for. Only an internal project may leave it empty.',
    }),

    project_manager: Field.lookup('sys_user', {
      label: 'Project Manager',
      group: 'identity',
      defaultValue: cel`'psa_project_manager' in current_user.positions ? current_user.id : null`,
      description: 'Approves the time on the project, which cannot become Active without one. Choosing somebody else takes the one before off the staffing.',
    }),

    billing_type: Field.select({
      label: 'Billing Type',
      group: 'identity',
      requiredWhen: P`record.kind == "delivery"`,
      options: PROJECT_BILLING_TYPE_OPTIONS,
      description: 'How the customer pays for the work. Only a delivery project needs it.',
    }),

    status: Field.select({
      label: 'Status',
      group: 'identity',
      requiredWhen: P`true`, // `required` and `showOnCreate: false` do not go together
      showOnCreate: false,
      trackHistory: true,
      options: PROJECT_STATUS_OPTIONS.map((o) => (o.value === 'draft' ? { ...o, default: true } : o)),
    }),

    description: Field.textarea({
      label: 'Description',
      group: 'identity',
      showOnCreate: false,
    }),

    source_project: Field.lookup('psa_project', {
      label: 'Won From',
      group: 'identity',
      showOnCreate: false,
      description: 'For a delivery project: the presales project it was won from.',
    }),

    planned_start: Field.date({ label: 'Planned Start', group: 'plan' }),
    planned_end: Field.date({ label: 'Planned End', group: 'plan' }),
    actual_start: Field.date({ label: 'Actual Start', group: 'plan', showOnCreate: false }),
    actual_end: Field.date({ label: 'Actual End', group: 'plan', showOnCreate: false }),

    time_entry_locked: Field.boolean({
      label: 'Lock Time',
      group: 'plan',
      showOnCreate: false,
      defaultValue: false,
      trackHistory: true,
      description: 'While ticked, no timesheet on this project can be submitted. Drafts can still be written.',
    }),

    planned_revenue: Field.currency({
      label: 'Contract Value',
      group: 'financials',
      requiredPermissions: [SeePrice.name],
      min: 0,
      description: 'What the customer pays for this project. Gross margin is measured against it.',
    }),

    actual_labor_cost: Field.summary({
      label: 'Labor Cost',
      group: 'financials',
      requiredPermissions: [SeePeopleCost.name],
      scale: 2,
      readonly: true,
      summaryOperations: {
        object: 'psa_timesheet',
        field: 'total_cost',
        function: 'sum',
        relationshipField: 'psa_project',
        filter: { status: 'approved' },
      },
    }),

    billable_labor_amount: Field.summary({
      label: 'Billable Labor',
      group: 'financials',
      requiredPermissions: [SeePrice.name],
      scale: 2,
      readonly: true,
      summaryOperations: {
        object: 'psa_timesheet',
        field: 'total_bill_amount',
        function: 'sum',
        relationshipField: 'psa_project',
        filter: { status: 'approved' },
      },
    }),

    gross_margin: Field.formula({
      label: 'Gross Margin',
      group: 'financials',
      requiredPermissions: [SeePeopleCost.name],
      returnType: 'currency',
      scale: 2,
      expression: F`coalesce(record.planned_revenue, 0) - coalesce(record.actual_labor_cost, 0)`,
    }),

    gross_margin_percent: Field.formula({
      label: 'Gross Margin %',
      group: 'financials',
      requiredPermissions: [SeePeopleCost.name],
      returnType: 'percent',
      max: 100,
      scale: 1,
      percentDisplay: 'plain',
      expression: F`coalesce(record.planned_revenue, 0) > 0 ? (record.planned_revenue - coalesce(record.actual_labor_cost, 0)) * 100 / record.planned_revenue : null`,
    }),

    team_members: Field.lookup('sys_user', {
      label: 'Team',
      group: 'team',
      multiple: true,
      readonly: true,
    }),
  },

  validations: [
    {
      name: 'project_planned_dates',
      type: 'script',
      severity: 'error',
      message: 'Planned End must be on or after Planned Start.',
      condition: P`has(record.planned_start) && record.planned_start != null && has(record.planned_end) && record.planned_end != null && record.planned_end < record.planned_start`,
    },
    {
      name: 'project_status_progression',
      type: 'state_machine',
      severity: 'error',
      message:
        'This status change is not allowed. A project moves Draft → Active → Completed → Closed; Active and On Hold switch back and forth, a completed project can be reopened, and an open project can be Cancelled.',
      field: 'status',
      initialStates: ['draft', 'active'],
      transitions: {
        draft: ['active', 'cancelled'],
        active: ['on_hold', 'completed', 'cancelled'],
        on_hold: ['active', 'cancelled'],
        completed: ['closed', 'active'],
        closed: [],
        cancelled: [],
      },
    },
  ],

  indexes: [
    { fields: ['owner_id'] },
    { fields: ['psa_customer'] },
    { fields: ['status'] },
    { fields: ['project_manager'] },
  ],

  // Whose weeks a project manager sees (`psa_person_week`): a policy in `src/security/time.rights.ts` reads it at each request.
  membershipKeys: {
    psa_my_team_ids: { userField: 'project_manager', valueField: 'team_members', filter: 'status == "active"', label: 'People on My Active Projects' },
  },

  enable: {
    trackHistory: true,
    files: true,
    apiEnabled: true,
    apiMethods: ['get', 'list', 'create', 'update', 'delete'],
  },
});
