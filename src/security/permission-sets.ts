// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { FULL, READ } from './_levels.js';
import { CloseTime, SeePeopleCost, SeePrice } from './capabilities.js';
import { CUSTOMER_RIGHTS } from './customers.rights.js';
import { PEOPLE_RIGHTS } from './people.rights.js';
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

/** Money. `bill`: what the customer pays. `cost`: what people cost, and what follows from it. */
const MONEY_FIELDS = {
  bill: [
    'psa_rate_card.bill_rate',
    'psa_time_entry.bill_rate', 'psa_time_entry.bill_amount',
    'psa_timesheet.total_bill_amount',
    'psa_project.planned_revenue', 'psa_project.billable_labor_amount',
  ],
  cost: [
    'psa_rate_card.cost_rate',
    'psa_time_entry.cost_rate', 'psa_time_entry.cost_amount',
    'psa_timesheet.total_cost',
    'psa_project.actual_labor_cost', 'psa_project.gross_margin', 'psa_project.gross_margin_percent',
  ],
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
  description: 'Reads the projects they are staffed on and writes their own timesheets, without seeing prices, cost or margin.',
  objects: {
    ...CUSTOMER_RIGHTS.member,
    ...PEOPLE_RIGHTS.member,
    ...PROJECT_RIGHTS.member,
    ...RATE_RIGHTS.member,
    ...SETTINGS_RIGHTS.member,
    ...TIME_RIGHTS.member,
    ...COLLABORATION,
  },
  fields: closed(MONEY_FIELDS.bill, MONEY_FIELDS.cost, PERSON_FIELDS.kept, PERSON_FIELDS.sees_cost),
};

export const ProjectManagerSet = {
  name: 'psa_project_manager',
  label: 'Project Manager',
  description: 'Opens and runs projects, staffs them at a rate card, and approves the team\'s timesheets. Reaches the projects they own, manage or are staffed on, with their prices and without cost.',
  systemPermissions: [SeePrice.name],
  objects: {
    ...exported({
      ...CUSTOMER_RIGHTS.manager,
      ...PEOPLE_RIGHTS.manager,
      ...PROJECT_RIGHTS.manager,
      ...RATE_RIGHTS.manager,
      ...SETTINGS_RIGHTS.manager,
      ...TIME_RIGHTS.manager,
    }),
    ...COLLABORATION,
  },
  fields: { ...open(MONEY_FIELDS.bill), ...closed(MONEY_FIELDS.cost, PERSON_FIELDS.kept, PERSON_FIELDS.sees_cost) },
  rowLevelSecurity: TIME_POLICIES.manager,
};

export const DeliveryLeadSet = {
  name: 'psa_delivery_lead',
  label: 'Project Director',
  description: 'Reads every project and timesheet with its prices and without cost, edits every project, approves the project managers\' own time, and keeps the people and the prices on the rate cards.',
  systemPermissions: [SeePrice.name],
  objects: {
    ...exported({
      ...CUSTOMER_RIGHTS.lead,
      ...PEOPLE_RIGHTS.lead,
      ...PROJECT_RIGHTS.lead,
      ...RATE_RIGHTS.lead,
      ...SETTINGS_RIGHTS.lead,
      ...TIME_RIGHTS.lead,
    }),
    ...COLLABORATION,
  },
  fields: { ...open(MONEY_FIELDS.bill, PERSON_FIELDS.kept), ...closed(MONEY_FIELDS.cost, PERSON_FIELDS.sees_cost) },
  rowLevelSecurity: TIME_POLICIES.lead,
};

export const FinanceSet = {
  name: 'psa_finance',
  label: 'Project Accountant',
  description: 'Reads every project and timesheet with its prices, cost and margin, keeps the people and the rate cards, closes time, and decides who sees cost.',
  systemPermissions: [SeePrice.name, SeePeopleCost.name, CloseTime.name],
  objects: {
    ...exported({
      ...CUSTOMER_RIGHTS.finance,
      ...PEOPLE_RIGHTS.finance,
      ...PROJECT_RIGHTS.finance,
      ...RATE_RIGHTS.finance,
      ...SETTINGS_RIGHTS.finance,
      ...TIME_RIGHTS.finance,
    }),
    ...COLLABORATION,
  },
  fields: open(MONEY_FIELDS.bill, MONEY_FIELDS.cost, PERSON_FIELDS.kept, PERSON_FIELDS.sees_cost),
  rowLevelSecurity: TIME_POLICIES.finance,
};
