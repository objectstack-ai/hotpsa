// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import { FULL, READ } from './_levels.js';
import { CUSTOMER_RIGHTS } from './customers.rights.js';
import { PROJECT_RIGHTS } from './projects.rights.js';
import { RATE_RIGHTS } from './rates.rights.js';
import { TIME_RIGHTS } from './time.rights.js';

/**
 * Who may do what. Three sets, handed out by the three positions in `positions.ts`.
 * Cost is hidden from project members field by field; the other two sets name the same
 * fields readable, so someone holding both a member and a manager role reads them.
 * What each set may do with an object is in the `*.rights.ts` file of its area, beside this one.
 */

/** What a project member never sees: what people cost, and what a project earns. */
const MONEY_FIELDS = [
  'psa_rate_card.cost_rate',
  'psa_time_entry.cost_rate', 'psa_time_entry.cost_amount',
  'psa_timesheet.total_cost',
  'psa_project.planned_revenue', 'psa_project.actual_labor_cost', 'psa_project.billable_labor_amount',
  'psa_project.gross_margin', 'psa_project.gross_margin_percent',
];
const fields = (access: { readable: boolean; editable: boolean }) =>
  Object.fromEntries(MONEY_FIELDS.map((f) => [f, { ...access }]));

const COLLABORATION = {
  sys_attachment: { ...READ, allowCreate: true, allowDelete: true },
  sys_comment: FULL,
  sys_activity: READ,
};

export const ProjectMemberSet = {
  name: 'psa_project_member',
  label: 'Project Member',
  description: 'Reads the projects they are staffed on and writes their own timesheets, without seeing cost or margin.',
  objects: {
    ...CUSTOMER_RIGHTS.member,
    ...PROJECT_RIGHTS.member,
    ...RATE_RIGHTS.member,
    ...TIME_RIGHTS.member,
    ...COLLABORATION,
  },
  fields: fields({ readable: false, editable: false }),
};

export const ProjectManagerSet = {
  name: 'psa_project_manager',
  label: 'Project Manager',
  description: 'Opens and runs projects, staffs them at a rate card, and approves the team\'s timesheets. Reaches the projects they own, manage or are staffed on.',
  objects: {
    ...CUSTOMER_RIGHTS.manager,
    ...PROJECT_RIGHTS.manager,
    ...RATE_RIGHTS.manager,
    ...TIME_RIGHTS.manager,
    ...COLLABORATION,
  },
  fields: fields({ readable: true, editable: true }),
};

export const DeliveryLeadSet = {
  name: 'psa_delivery_lead',
  label: 'Delivery Lead',
  description: 'Reads every project and timesheet with its cost and margin, and keeps the rate cards.',
  objects: {
    ...CUSTOMER_RIGHTS.lead,
    ...PROJECT_RIGHTS.lead,
    ...RATE_RIGHTS.lead,
    ...TIME_RIGHTS.lead,
    ...COLLABORATION,
  },
  fields: fields({ readable: true, editable: true }),
};
