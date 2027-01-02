// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { FULL, READ } from './_levels.js';
import { CloseTime, FillInWeek, SeeExpenses, SeePeopleCost, SeePrice, SeeProjectCost } from './capabilities.js';
import { CUSTOMER_RIGHTS } from './customers.rights.js';
import { EXPENSE_POLICIES, EXPENSE_RIGHTS } from './expenses.rights.js';
import { HISTORY_ACCESS } from './history.access.js';
import { PEOPLE_RIGHTS } from './people.rights.js';
import { PROJECT_COST_ACCESS } from './project_cost.access.js';
import { PROJECT_COST_RIGHTS } from './project_cost.rights.js';
import { PROJECT_RIGHTS } from './projects.rights.js';
import { RATE_RIGHTS } from './rates.rights.js';
import { SETTINGS_RIGHTS } from './settings.rights.js';
import { TIME_POLICIES, TIME_RIGHTS } from './time.rights.js';

/**
 * Who may do what. Four sets, each handed out by the position of the same area in `src/positions`.
 *
 * What a set may do with an object is in the `*.rights.ts` file of its area, beside this one. An object stands in exactly one of
 * these files: of two, the last one spread below would win without a word. A new file is put into all four sets.
 *
 * The platform shows a field that no set names, and where somebody holds several sets, one that opens a field is enough. So each
 * set says for every field below whether it opens it. `test/postgres/access.test.ts` reads every object as every position.
 *
 * Money is open only to who holds a set that opens it: each money field asks for a capability on the object as well
 * (`capabilities.ts`), and the set hands that out.
 */

/** Money. `bill`: what the customer pays. `cost`: what people cost. `project_cost`: what a project costs, and its margin. `expense`: what somebody paid. */
const MONEY_FIELDS = {
  bill: [
    'psa_rate_card.bill_rate', 'psa_project_job.bill_rate', 'psa_project_job.approved_at_price', 'psa_project_job.approved_when_billable', 'psa_project_job.approved_amount',
    'psa_project_job.submitted_at_price', 'psa_project_job.submitted_amount', 'psa_project_job.amount_left',
    'psa_rate_change.rate_before', 'psa_rate_change.rate_after', 'psa_rate_change.reason', // people write prices into the reason
    'psa_time_entry.bill_rate', 'psa_time_entry.bill_amount',
    'psa_timesheet.total_bill_amount',
    'psa_project.planned_revenue', 'psa_project.original_contract_value', 'psa_project.billing_cap', 'psa_project.original_billing_cap',
    'psa_project.jobs_approved_amount', 'psa_project.billable_labor_amount',
  ],
  cost: [
    'psa_rate_card.cost_rate', 'psa_person_cost.cost_rate', 'psa_job_cost.budget_cost_rate',
    'psa_time_entry.cost_rate', 'psa_time_entry.cost_amount', 'psa_time_entry.cost_source', 'psa_time_entry.job_cost',
    'psa_timesheet.total_cost', 'psa_timesheet.known_cost', 'psa_timesheet.entries_without_cost', 'psa_timesheet.project_cost',
  ],
  project_cost: [
    'psa_project_cost.actual_labor_cost', 'psa_project_cost.known_labor_cost', 'psa_project_cost.entries_without_cost', 'psa_project_cost.cost_incomplete',
    'psa_project_cost.gross_margin', 'psa_project_cost.gross_margin_percent',
    'psa_job_cost.known_approved_cost', 'psa_job_cost.approved_without_cost', 'psa_job_cost.approved_cost',
    'psa_job_cost.known_submitted_cost', 'psa_job_cost.submitted_without_cost', 'psa_job_cost.submitted_cost', 'psa_job_cost.cost_left', 'psa_job_cost.cost_left_estimated',
  ],
  expense: ['psa_expense.amount'],
};

/** The sums over hours whose own cost stays closed to them. The mark and the management of the project decide whose they are. */
const SUM_ALONE = {
  readable: true, editable: true, rollupSourceUnreadableReason: 'Who sees cost reads that of a project, and not that of a person, a timesheet or an hour.',
};
const TOTAL_ALONE = {
  'psa_project_cost.known_labor_cost': SUM_ALONE, 'psa_project_cost.entries_without_cost': SUM_ALONE,
  'psa_job_cost.known_approved_cost': SUM_ALONE, 'psa_job_cost.approved_without_cost': SUM_ALONE,
  'psa_job_cost.known_submitted_cost': SUM_ALONE, 'psa_job_cost.submitted_without_cost': SUM_ALONE,
};

/** What is known of a person beside the name. Of the positions, Finance alone knows who sees cost. */
const PERSON_FIELDS = {
  kept: ['psa_person.user', 'psa_person.weekly_hours', 'psa_person.active'],
  sees_cost: ['psa_person.sees_cost'],
};

const open = (...names: string[][]) => Object.fromEntries(names.flat().map((f) => [f, { readable: true, editable: true }]));
const closed = (...names: string[][]) => Object.fromEntries(names.flat().map((f) => [f, { readable: false, editable: false }]));

const COLLABORATION = {
  sys_attachment: { ...READ, allowCreate: true, allowDelete: true },
  sys_comment: FULL,
  sys_activity: READ,
};

/** Who reads an object may also take it out as a file. It holds the fields that they read, and no others. */
const exported = <Rights extends object>(objects: Record<string, Rights>) =>
  Object.fromEntries(Object.entries(objects).map(([name, rights]) => [name, { ...rights, allowExport: true }]));

export const ProjectMemberSet = {
  name: 'psa_project_member',
  label: 'Project Member',
  description: 'Reads the projects they are staffed on and writes their own timesheets and expenses, without seeing prices, cost or margin.',
  systemPermissions: [FillInWeek.name, SeeExpenses.name],
  objects: {
    ...CUSTOMER_RIGHTS.member,
    ...PEOPLE_RIGHTS.member,
    ...PROJECT_RIGHTS.member,
    ...PROJECT_COST_RIGHTS.member,
    ...RATE_RIGHTS.member,
    ...SETTINGS_RIGHTS.member,
    ...TIME_RIGHTS.member,
    ...EXPENSE_RIGHTS.member,
    ...COLLABORATION,
  },
  rowLevelSecurity: [...TIME_POLICIES.member, ...HISTORY_ACCESS.member],
  fields: { ...open(MONEY_FIELDS.expense), ...closed(MONEY_FIELDS.bill, MONEY_FIELDS.cost, MONEY_FIELDS.project_cost, PERSON_FIELDS.kept, PERSON_FIELDS.sees_cost) },
};

export const ProjectManagerSet = {
  name: 'psa_project_manager',
  label: 'Project Manager',
  description: 'Opens and runs projects, adds their jobs, puts people on them, and approves the team\'s timesheets and expenses. Reaches the projects they manage or are staffed on, with their prices. Sees cost and margin only of the projects they manage, and only with Sees Cost.',
  systemPermissions: [FillInWeek.name, SeeExpenses.name, SeePrice.name, SeeProjectCost.name],
  objects: {
    ...exported({
      ...CUSTOMER_RIGHTS.manager,
      ...PEOPLE_RIGHTS.manager,
      ...PROJECT_RIGHTS.manager,
      ...PROJECT_COST_RIGHTS.manager,
      ...RATE_RIGHTS.manager,
      ...SETTINGS_RIGHTS.manager,
      ...TIME_RIGHTS.manager,
      ...EXPENSE_RIGHTS.manager,
    }),
    ...COLLABORATION,
  },
  rowLevelSecurity: [...PROJECT_COST_ACCESS.manager, ...TIME_POLICIES.manager, ...EXPENSE_POLICIES.manager, ...HISTORY_ACCESS.manager],
  fields: { ...open(MONEY_FIELDS.expense, MONEY_FIELDS.bill, MONEY_FIELDS.project_cost), ...TOTAL_ALONE, ...closed(MONEY_FIELDS.cost, PERSON_FIELDS.kept, PERSON_FIELDS.sees_cost) },
};

export const DeliveryLeadSet = {
  name: 'psa_delivery_lead',
  label: 'Project Director',
  description: 'Reads every project, timesheet and expense with its prices, edits every project, sees cost and margin only with Sees Cost, approves the project managers\' own time and expenses, and keeps the people and the prices on the rate cards.',
  systemPermissions: [FillInWeek.name, SeeExpenses.name, SeePrice.name, SeeProjectCost.name],
  objects: {
    ...exported({
      ...CUSTOMER_RIGHTS.lead,
      ...PEOPLE_RIGHTS.lead,
      ...PROJECT_RIGHTS.lead,
      ...PROJECT_COST_RIGHTS.lead,
      ...RATE_RIGHTS.lead,
      ...SETTINGS_RIGHTS.lead,
      ...TIME_RIGHTS.lead,
      ...EXPENSE_RIGHTS.lead,
    }),
    ...COLLABORATION,
  },
  rowLevelSecurity: [...PROJECT_COST_ACCESS.lead, ...TIME_POLICIES.lead, ...EXPENSE_POLICIES.lead, ...HISTORY_ACCESS.lead],
  fields: { ...open(MONEY_FIELDS.expense, MONEY_FIELDS.bill, MONEY_FIELDS.project_cost, PERSON_FIELDS.kept), ...TOTAL_ALONE, ...closed(MONEY_FIELDS.cost, PERSON_FIELDS.sees_cost) },
};

export const FinanceSet = {
  name: 'psa_finance',
  label: 'Project Accountant',
  description: 'Reads every project, timesheet and expense with its prices, cost and margin, keeps the people, what they cost and the rate cards, closes time, and decides who sees cost.',
  systemPermissions: [FillInWeek.name, SeeExpenses.name, SeePrice.name, SeePeopleCost.name, SeeProjectCost.name, CloseTime.name],
  objects: {
    ...exported({
      ...CUSTOMER_RIGHTS.finance,
      ...PEOPLE_RIGHTS.finance,
      ...PROJECT_RIGHTS.finance,
      ...PROJECT_COST_RIGHTS.finance,
      ...RATE_RIGHTS.finance,
      ...SETTINGS_RIGHTS.finance,
      ...TIME_RIGHTS.finance,
      ...EXPENSE_RIGHTS.finance,
    }),
    ...COLLABORATION,
  },
  rowLevelSecurity: [...PROJECT_COST_ACCESS.finance, ...TIME_POLICIES.finance, ...EXPENSE_POLICIES.finance, ...HISTORY_ACCESS.finance],
  fields: open(MONEY_FIELDS.expense, MONEY_FIELDS.bill, MONEY_FIELDS.cost, MONEY_FIELDS.project_cost, PERSON_FIELDS.kept, PERSON_FIELDS.sees_cost),
};
