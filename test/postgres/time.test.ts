import { afterAll, beforeAll, expect, test } from 'vitest';
import { expectOk, startApp, type RunningApp } from '../kit/app';
import { people, staffedProject, type Person } from '../kit/people';

let app: RunningApp;
let manager: Person;
let team: Person[];
let outsider: Person;
beforeAll(async () => {
  app = await startApp('objectstack.config.ts');
  [manager] = await people(app, 1, 'psa_project_manager');
  team = await people(app, 6, 'psa_team_member');
  [outsider] = await people(app, 1, 'psa_team_member');
});
afterAll(() => app?.stop());

const book = (person: Person, project: string, day: string, hours: number) =>
  person.user.call('POST', '/data/psa_time_entry', { psa_project: project, entry_date: day, hours });
const sheetsOf = (project: string) =>
  app.database.query<{ id: string; owner_id: string; total_hours: string }>(`select id, owner_id, total_hours from psa_timesheet where psa_project = '${project}'`);

test('a week that is filled in all at once lands on one timesheet', async () => {
  const project = await staffedProject(app, manager, team, 'One week');
  // Monday to Friday, every person, in the same moment: as a page that saves a whole week does.
  const days = ['2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06'];
  const answers = await Promise.all(team.flatMap((person) => days.map((day) => book(person, project.id, day, 8))));
  expect(answers.filter((answer) => !answer.ok).map((answer) => `${answer.status} ${answer.code} ${answer.message}`)).toEqual([]);
  const sheets = await sheetsOf(project.id);
  expect(sheets.map((sheet) => [sheet.owner_id, Number(sheet.total_hours)]).sort()).toEqual(team.map((person) => [person.id, 40]).sort());
});

test('timesheets that are approved in the same moment all count toward the project, once', async () => {
  const project = await staffedProject(app, manager, team, 'One moment');
  for (const person of team) expectOk(await book(person, project.id, '2026-03-04', 5), 'book');
  const sheets = await sheetsOf(project.id);
  for (const person of team) {
    const sheet = sheets.find((one) => one.owner_id === person.id)!;
    expectOk(await person.user.call('PATCH', `/data/psa_timesheet/${sheet.id}`, { status: 'submitted' }), 'submit');
  }
  const requests = await app.database.query<{ id: string }>(
    `select id from sys_approval_request where status = 'pending' and record_id in (${sheets.map((sheet) => `'${sheet.id}'`).join(', ')})`,
  );
  expect(requests).toHaveLength(6);
  const answers = await Promise.all(requests.map(({ id }) => manager.user.call('POST', `/approvals/requests/${id}/approve`, { comment: 'ok' })));
  expect(answers.map((answer) => answer.status)).toEqual(Array(6).fill(200));
  // 6 people, 5 hours each, an hour costs 50 and is billed at 100.
  const { data } = await manager.user.call('GET', `/data/psa_project/${project.id}`);
  const seen = data.record ?? data;
  expect([Number(seen.actual_labor_cost), Number(seen.billable_labor_amount), Number(seen.gross_margin)]).toEqual([1500, 3000, 8500]);
});

test('over the API, who is not staffed neither sees the project nor books on it, and a team member sees no money', async () => {
  const project = await staffedProject(app, manager, team.slice(0, 1), 'Closed circle');
  expect((await outsider.user.call('GET', `/data/psa_project/${project.id}`)).ok).toBe(false);
  expect((await book(outsider, project.id, '2026-03-04', 1)).ok).toBe(false);
  const { data } = await team[0].user.call('GET', `/data/psa_project/${project.id}`);
  const seen = data.record ?? data;
  expect(seen.name).toBe('Closed circle');
  for (const field of ['planned_revenue', 'actual_labor_cost', 'billable_labor_amount', 'gross_margin']) expect(seen, field).not.toHaveProperty(field);
});
