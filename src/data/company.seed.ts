// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { Contact } from '../objects/contact.object.js';
import { Customer } from '../objects/customer.object.js';
import { Person } from '../objects/person.object.js';
import { Project } from '../objects/project.object.js';
import { ProjectJob } from '../objects/project_job.object.js';
import { ProjectMember } from '../objects/project_member.object.js';
import { TimeEntry } from '../objects/time_entry.object.js';
import { Timesheet } from '../objects/timesheet.object.js';

/**
 * A company at work: who works on what, and the hours of the last eight weeks. `pnpm dev` alone loads it, as one of the
 * `devPlugins` of `objectstack.config.ts`, because its people (`demo_staff.ts`) exist nowhere else. No build holds these rows.
 *
 * Totals, cost and approvers are never written here: the app works them out as these rows are saved. Nothing may ask for an approval while rows
 * are loaded, so the weeks that wait are loaded as drafts, and `demo_weeks.plugin.mjs` lets their people submit them.
 *
 * Every row that holds a date has an id of its own. By its date a later start would take it for another row.
 */
const [GRETA, FARAH, PRIYA, MARCUS, ANNA, ELENA, TOM, YUKI] = [
  'Greta Holm', 'Farah Nasser', 'Priya Raman', 'Marcus Feld', 'Anna Lindqvist', 'Elena Costa', 'Tom Becker', 'Yuki Sato',
];
const [SENIOR, CONSULTANT, ARCHITECT, INTERNAL] = ['Senior Consultant', 'Consultant', 'Lead Architect', 'Internal Delivery'];

const people = defineSeed(Person, {
  externalId: 'user',
  records: [
    { user: GRETA, sees_cost: true },
    { user: FARAH, weekly_hours: 32, sees_cost: true },
    { user: PRIYA, usual_job: SENIOR, sees_cost: true },
    { user: MARCUS, usual_job: ARCHITECT },
    { user: ANNA, usual_job: SENIOR },
    { user: ELENA, usual_job: ARCHITECT },
    { user: TOM, usual_job: CONSULTANT },
    { user: YUKI, usual_job: CONSULTANT },
  ],
});

const customers = defineSeed(Customer, {
  externalId: 'name',
  records: [
    { name: 'Kestrel Insurance', status: 'active', industry: 'Insurance', website: 'https://kestrel-insurance.example' },
  ],
});

const contacts = defineSeed(Contact, {
  externalId: 'email',
  records: [
    { name: 'Noor Haddad', psa_customer: 'Kestrel Insurance', job_title: 'Head of Claims', email: 'noor@kestrel-insurance.example' },
  ],
});

/** A day counted from the Monday of the week in which the rows are loaded. */
const fromMonday = (days: number) => cel`addDays(today(), ${days} - (today().getDayOfWeek() + 6) % 7)`;

const PROJECTS = {
  clinic: 'Clinic Operations Rollout',
  hub: 'Regional Hub Integration',
  claims: 'Claims Portal Upgrade',
  metering: 'Metering Platform Proposal',
  practice: 'Consulting Methods',
  grid: 'Grid Reporting Phase Two',
  intake: 'Patient Intake Redesign',
  route: 'Route Planning Assessment',
};
type ProjectKey = keyof typeof PROJECTS;

const projects = defineSeed(Project, {
  externalId: 'name',
  records: [
    {
      name: PROJECTS.clinic, kind: 'delivery', billing_type: 'fixed_fee', status: 'active', psa_customer: 'Northwind Health', project_manager: PRIYA,
      description: 'Three clinics move to one way of planning shifts and rooms.',
      planned_start: fromMonday(-56), planned_end: fromMonday(-3), actual_start: fromMonday(-56), planned_revenue: 36000,
    },
    {
      name: PROJECTS.hub, kind: 'delivery', billing_type: 'time_and_materials', status: 'active', psa_customer: 'Alder Logistics', project_manager: MARCUS,
      description: 'Four regional hubs, billed monthly on approved hours. Just begun.',
      planned_start: fromMonday(-14), planned_end: fromMonday(151), actual_start: fromMonday(-14), planned_revenue: 260000,
    },
    {
      name: PROJECTS.claims, kind: 'delivery', billing_type: 'time_and_materials', status: 'active', psa_customer: 'Kestrel Insurance', project_manager: MARCUS,
      description: 'The portal for claims gets a new version without a day of standstill.',
      planned_start: fromMonday(-42), planned_end: fromMonday(25), actual_start: fromMonday(-35), planned_revenue: 72000,
    },
    {
      name: PROJECTS.metering, kind: 'presales', billing_type: 'non_billable', status: 'active', psa_customer: 'Brightwater Energy', project_manager: MARCUS,
      description: 'Solution design, a phased plan and the effort estimate.',
      planned_start: fromMonday(-28), planned_end: fromMonday(11), actual_start: fromMonday(-28),
    },
    {
      name: PROJECTS.practice, kind: 'internal', billing_type: 'non_billable', status: 'active', project_manager: PRIYA,
      description: 'Internal time on templates and training.',
      planned_start: fromMonday(-56), planned_end: fromMonday(109), actual_start: fromMonday(-56),
    },
    {
      name: PROJECTS.grid, kind: 'delivery', billing_type: 'fixed_fee', status: 'draft', psa_customer: 'Brightwater Energy', project_manager: PRIYA,
      description: 'Waits for the signature.',
      planned_start: fromMonday(21), planned_end: fromMonday(95), planned_revenue: 88000,
    },
    {
      name: PROJECTS.intake, kind: 'delivery', billing_type: 'fixed_fee', status: 'on_hold', psa_customer: 'Northwind Health', project_manager: PRIYA,
      description: 'Stopped until the customer has chosen a new head of patient services.',
      planned_start: fromMonday(-56), planned_end: fromMonday(46), actual_start: fromMonday(-56), planned_revenue: 54000,
    },
    {
      name: PROJECTS.route, kind: 'delivery', billing_type: 'fixed_fee', status: 'completed', psa_customer: 'Alder Logistics', project_manager: MARCUS,
      description: 'How the vans are planned today, and what that costs. Led to the integration of the hubs.',
      planned_start: fromMonday(-56), planned_end: fromMonday(-31), actual_start: fromMonday(-56), actual_end: fromMonday(-32), planned_revenue: 42000,
    },
  ],
});

/**
 * Who works on a project, and the hours of each week: eight weeks from the oldest to the last one, Monday to Friday, then the Monday of this week.
 * A dash or an empty text is no hours. A week marked `?` waits for approval, and `!` was rejected.
 * Nobody is alone on a job: its cost would tell what that person costs.
 */
const TEAM: { project: ProjectKey; person: string; responsibility: string; card: string; share: number; weeks: string[] }[] = [
  { project: 'clinic', person: PRIYA, responsibility: 'project_manager', card: SENIOR, share: 35,
    weeks: ['2.5 3 2 3.5 -', '3.5 3 2 3 -', '3.5 3.5 2 3 -', '3 3.5 1.5 3.5 -', '3 2.5 2 3 -', '3.5 3 2.5 3 -', '3.5 2.5 2.5 3.5 -', '? 3.5 3 2 3 -', '4'] },
  { project: 'clinic', person: ANNA, responsibility: 'consultant', card: SENIOR, share: 60,
    weeks: ['4.5 5 4 5 4', '4 5 4 4.5 3.5', '4.5 5 4.5 5 4', '4 5.5 4 - -', '5 5 5.5 4 4', '5 5 5.5 4.5 4', '5.5 4.5 5.5 3.5 4', '? 4.5 5.5 5 3.5 4.5', '4.5'] },
  { project: 'clinic', person: TOM, responsibility: 'consultant', card: CONSULTANT, share: 50,
    weeks: ['5 5 4 5 4.5', '5 4.5 4 5.5 3.5', '4.5 5 4 5 4.5', '5.5 5 4 5.5 4.5', '5.5 5 4.5 5.5 4', '5.5 5 - - -', '5 4 4.5 5 3', '? 5 4 5 5 2.5', '4'] },
  { project: 'clinic', person: YUKI, responsibility: 'consultant', card: CONSULTANT, share: 50,
    weeks: ['4 4 5 4.5 3', '3.5 4.5 5 4.5 3.5', '4.5 3.5 5 4 2.5', '4 4 5 4 3', '5 4.5 5 4.5 3', '5.5 4 5.5 4.5 3', '! 5 4 5 - 3', '5 4 4.5 4 3', '4'] },
  { project: 'hub', person: MARCUS, responsibility: 'project_manager', card: ARCHITECT, share: 40,
    weeks: ['', '', '', '', '', '', '3 3.5 3 1.5 3', '4 3 3.5 3.5 2', '3'] },
  { project: 'hub', person: ELENA, responsibility: 'architect', card: ARCHITECT, share: 30,
    weeks: ['', '', '', '', '', '', '2.5 4 2 3 2.5', '3.5 1.5 3.5 2 4', '3'] },
  { project: 'hub', person: TOM, responsibility: 'consultant', card: CONSULTANT, share: 25,
    weeks: ['', '', '', '', '', '', '- 1.5 1 1 2.5', '- 2 1.5 1.5 3', '4'] },
  { project: 'hub', person: YUKI, responsibility: 'consultant', card: CONSULTANT, share: 20,
    weeks: ['', '', '', '', '', '', '- 1 3.5 1.5 -', '1 3 1 2 -', '3.5'] },
  { project: 'claims', person: MARCUS, responsibility: 'project_manager', card: ARCHITECT, share: 35,
    weeks: ['', '', '', '3.5 4 4 5.5 4', '5 3.5 5.5 4.5 3', '4 2.5 4.5 4 3.5', '2.5 3 2 3 2', '1.5 3 3 2.5 2', '3.5'] },
  { project: 'claims', person: ELENA, responsibility: 'architect', card: ARCHITECT, share: 50,
    weeks: ['', '', '', '4.5 3.5 4 4.5 5.5', '6 6.5 5 6 5', '6 5 6 5 4', '4 4 4.5 5.5 3', '? 4 5.5 4.5 4 3.5', '5'] },
  { project: 'claims', person: TOM, responsibility: 'consultant', card: CONSULTANT, share: 25,
    weeks: ['', '', '', '- - 2 2.5 3', '3 3 4.5 3.5 2.5', '3.5 2 - - -', '2 3 2 2 3', '? 3.5 2.5 1.5 2 -', ''] },
  { project: 'claims', person: YUKI, responsibility: 'consultant', card: CONSULTANT, share: 20,
    weeks: ['', '', '', '- - 1 3 2.5', '3 4.5 2 3 -', '2 3 2 3 -', '2.5 1.5 - 1.5 -', '2.5 - 1.5 2 -', ''] },
  { project: 'metering', person: MARCUS, responsibility: 'project_manager', card: SENIOR, share: 20,
    weeks: ['', '', '', '', '2.5 3 - 3 2', '2.5 3 1.5 - 3', '1.5 - 3 2.5 -', '- 2 2 - 2.5', '1.5'] },
  { project: 'metering', person: ANNA, responsibility: 'consultant', card: SENIOR, share: 35,
    weeks: ['', '', '', '', '3.5 2.5 2.5 4.5 3', '3.5 1.5 3.5 3.5 4.5', '2.5 3.5 3 3 2.5', '3 2.5 2 3 3', '3'] },
  { project: 'metering', person: ELENA, responsibility: 'architect', card: SENIOR, share: 20,
    weeks: ['', '', '', '', '2 2.5 3 - 2.5', '2 2 2.5 3 -', '2.5 - 2 - 1.5', '- 2 - 2.5 -', ''] },
  { project: 'practice', person: PRIYA, responsibility: 'project_manager', card: INTERNAL, share: 25,
    weeks: ['- - - 2.5 5.5', '- - - 2.5 4', '- 2 - - 3', '3 - 3.5 3 5', '- 3.5 5 2 4', '4.5 2.5 - 3 5', '3.5 - 5.5 2 6', '2 4 3 - 5.5', ''] },
  { project: 'practice', person: GRETA, responsibility: 'project_director', card: INTERNAL, share: 20,
    weeks: ['2 - 3.5 - -', '- 3.5 2.5 - -', '3 - - 4 -', '2 3 - - -', '- 2 - 3 2.5', '3 - 1.5 - -', '- 4 - 2.5 -', '2 - 3 - 2.5', '2.5'] },
  { project: 'practice', person: FARAH, responsibility: 'finance_partner', card: INTERNAL, share: 20,
    weeks: ['- - 1.5 - 4.5', '3 - - - 3', '- 2.5 - - 4', '- - 3 - 2.5', '4 - - 2 -', '- - 2 - 5.5', '2 - - 3 3', '? - 3.5 - - 4.5', '3'] },
  { project: 'practice', person: YUKI, responsibility: 'consultant', card: INTERNAL, share: 10,
    weeks: ['- - - 1 2.5', '- - - - 3.5', '- - - 2 3', '- 1 - 1 2', '- - - - 4', '- - - - 5', '- - - - 4.5', '- - - - 4', ''] },
  { project: 'intake', person: PRIYA, responsibility: 'project_manager', card: SENIOR, share: 35,
    weeks: ['3.5 3 4.5 2 3.5', '3.5 2 4 2.5 3.5', '1.5 3.5 3.5 - 2.5', '', '', '', '', '', ''] },
  { project: 'intake', person: ANNA, responsibility: 'consultant', card: SENIOR, share: 40,
    weeks: ['4.5 3 4 3 3.5', '3.5 3 4.5 3 2.5', '4 3 3.5 3.5 -', '', '', '', '', '', ''] },
  { project: 'route', person: MARCUS, responsibility: 'project_manager', card: ARCHITECT, share: 45,
    weeks: ['4 5 4 3 4', '5 4 4 4 3', '4 3 4 2 3', '3 2 2 - 2', '', '', '', '', ''] },
  { project: 'route', person: ELENA, responsibility: 'architect', card: ARCHITECT, share: 90,
    weeks: ['8 7 8 7 6', '7 8 7 8 6', '8 7 7 8 5', '4 4 3 4 -', '', '', '', '', ''] },
  { project: 'route', person: TOM, responsibility: 'consultant', card: CONSULTANT, share: 40,
    weeks: ['3 3 4 3 3', '3 3 3 2 3', '2 3 4 3 3', '3 2 2 - -', '', '', '', '', ''] },
  { project: 'route', person: YUKI, responsibility: 'consultant', card: CONSULTANT, share: 35,
    weeks: ['3 3 3 2 2', '4 3 2 3 2', '3 4 3 2 2', '2 3 2 - -', '', '', '', '', ''] },
];
/** The jobs of each project with their budget of hours. A job has an id of its own, because two projects can have jobs of the same name. */
const JOBS: Record<ProjectKey, Record<string, number>> = {
  clinic: { [SENIOR]: 250, [CONSULTANT]: 300 },
  hub: { [ARCHITECT]: 600, [CONSULTANT]: 900 },
  claims: { [ARCHITECT]: 260, [CONSULTANT]: 150 },
  metering: { [SENIOR]: 160 },
  practice: { [INTERNAL]: 400 },
  grid: { [SENIOR]: 200, [CONSULTANT]: 320 },
  intake: { [SENIOR]: 280 },
  route: { [ARCHITECT]: 180, [CONSULTANT]: 90 },
};
const jobId = (project: string, card: string) => `demo_job_${project}_${card.split(' ')[0].toLowerCase()}`;
const jobs = defineSeed(ProjectJob, {
  externalId: 'id',
  records: Object.entries(JOBS).flatMap(([project, cards]) => Object.entries(cards).map(([card, budget_hours]) => ({
    id: jobId(project, card), psa_project: PROJECTS[project as ProjectKey], rate_card: card, budget_hours,
  }))),
});

const staffed = TEAM.map(({ project, person, responsibility, card, share }) => ({
  psa_project: PROJECTS[project], person, responsibility, psa_project_job: jobId(project, card), allocation_percent: share,
}));

const staffing = defineSeed(ProjectMember, {
  externalId: ['psa_project', 'person'],
  records: staffed.filter(({ responsibility }) => responsibility !== 'project_manager'),
});

/** The app itself puts a project manager on the staffing, without a job. So each start writes these again, also over a change somebody made. */
const managers = defineSeed(ProjectMember, {
  externalId: ['psa_project', 'person'],
  mode: 'update',
  records: staffed.filter(({ responsibility }) => responsibility === 'project_manager').map(({ responsibility: _, ...row }) => row),
});

const WEEKS = TEAM.flatMap(({ project, person, card, weeks }) => weeks.flatMap((text, i) => {
  if (!text) return [];
  const weeksAgo = weeks.length - 1 - i;
  const mark = text.startsWith('?') ? 'waits' : text.startsWith('!') ? 'rejected' : weeksAgo === 0 ? 'draft' : 'approved';
  return [{
    id: `demo_${mark}_${project}_${person.split(' ')[0].toLowerCase()}_${weeksAgo}`,
    project, person, job: jobId(project, card), weeksAgo, approved: mark === 'approved',
    hours: text.replace(/^[?!] /, '').split(' ').map((one) => (one === '-' ? 0 : Number(one))),
  }];
}));

/** The app names the approver when a week is submitted. So one that is approved is loaded as submitted first, and then set to approved. */
const timesheets = defineSeed(Timesheet, {
  externalId: 'id',
  records: WEEKS.map(({ id, project, person, weeksAgo, approved }) => ({
    id, owner_id: person, psa_project: PROJECTS[project], status: approved ? 'submitted' : 'draft',
    period_start: fromMonday(-7 * weeksAgo), period_end: fromMonday(6 - 7 * weeksAgo),
  })),
});
const timesheetsApproved = defineSeed(Timesheet, {
  externalId: 'id',
  mode: 'update',
  records: WEEKS.filter(({ approved }) => approved).map(({ id }) => ({ id, status: 'approved' })),
});

const WORK: Record<ProjectKey, string[]> = {
  clinic: ['Workshop with the clinic', 'Shift plans', 'Training on site', 'Open points', 'Room plans'],
  hub: ['Interfaces of the hub', 'Test with the hub', 'Data of the customer', 'Plan for the next hub', 'Weekly call'],
  claims: ['Migration of open claims', 'Forms', 'Tests', 'Review with the customer', 'Release notes'],
  metering: ['Solution design', 'Estimate', 'Interviews', 'Phased plan', 'Review of the proposal'],
  practice: ['Templates', 'Training', 'Guide for new colleagues', 'Review of a template', 'Training'],
  grid: [],
  intake: ['Interviews', 'Process today', 'First draft of the process', 'Review', 'Open points'],
  route: ['Interviews with planners', 'Data of the tours', 'Model', 'Report', 'Presentation'],
};

const timeEntries = defineSeed(TimeEntry, {
  externalId: 'id',
  records: WEEKS.flatMap(({ id, project, job, weeksAgo, hours }) => hours.flatMap((worked, day) => (worked === 0 ? [] : [{
    id: `${id}_${day + 1}`, psa_timesheet: id, psa_project_job: job, entry_date: fromMonday(day - 7 * weeksAgo), hours: worked, notes: WORK[project][day],
  }]))),
});

/** `pnpm dev` makes this account itself. Like everybody, it sees cost and margin only with a position that opens them. */
const administrator: Seed = {
  object: 'sys_user_position',
  externalId: ['user_id', 'position'],
  records: [{ user_id: 'Dev Admin', position: 'psa_finance' }],
};

/** In this order: of two that write the same rows, the second one comes later. */
export const company = [
  administrator, people, customers, contacts, projects, jobs, staffing, managers, timesheets, timesheetsApproved, timeEntries,
];
