/**
 * One colour for each family of objects, in the menu and on its records. A new object takes the `color` of its family, and
 * its place in the list in `app.test.ts`.
 *
 * | Family    | `color`  | Objects                                  |
 * | --------- | -------- | ---------------------------------------- |
 * | Projects  | `teal`   | projects and their jobs                  |
 * | People    | `purple` | people, staffing                         |
 * | Time      | `orange` | time entries, timesheets, weeks, settings |
 * | Customers | `blue`   | customers, contacts                      |
 * | Money     | `green`  | rate cards and prices put right, what people cost, the margins of projects and jobs, expenses |
 *
 * `red` is kept for alerts.
 */
export { Customer } from './customer.object.js';
export { Contact } from './contact.object.js';
export { Person } from './person.object.js';
export { PersonCost } from './person_cost.object.js';
export { Project } from './project.object.js';
export { ProjectCost } from './project_cost.object.js';
export { ProjectJob } from './project_job.object.js';
export { JobCost } from './job_cost.object.js';
export { ProjectMember } from './project_member.object.js';
export { RateChange } from './rate_change.object.js';
export { RateCard } from './rate_card.object.js';
export { Settings } from './settings.object.js';
export { Timesheet } from './timesheet.object.js';
export { TimeEntry } from './time_entry.object.js';
export { Expense } from './expense.object.js';
export { PersonWeek } from './person_week.object.js';
export { WeekRow } from './week_row.object.js';
