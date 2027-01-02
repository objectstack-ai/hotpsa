import { afterAll, beforeAll, expect, test } from 'vitest';
import { expectOk, startApp, type RunningApp } from '../kit/app';
import { addJob, people, putOnJob, staffedProject, type Person } from '../kit/people';

let app: RunningApp;
let manager: Person;
let finance: Person;
let team: Person[];
let outsider: Person;
beforeAll(async () => {
  app = await startApp('objectstack.config.ts');
  [manager] = await people(app, 1, 'psa_project_manager');
  [finance] = await people(app, 1, 'psa_finance');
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

test('hours that are moved into a new week all at once land on one timesheet there', async () => {
  const project = await staffedProject(app, manager, team, 'Into a new week');
  const [from, to] = [['2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05'], ['2026-03-09', '2026-03-10', '2026-03-11', '2026-03-12']];
  // Each person moves the lines of their week in the same moment, one right after the other, and nobody has a timesheet for the next week yet.
  const lines: { person: Person; id: string; day: string }[] = [];
  for (const person of team) {
    for (const [at, day] of from.entries()) {
      const { data } = expectOk(await book(person, project.id, day, 2), 'book');
      lines.push({ person, id: (data.record ?? data).id, day: to[at] });
    }
  }
  const answers = await Promise.all(lines.map(({ person, id, day }) => person.user.call('PATCH', `/data/psa_time_entry/${id}`, { entry_date: day })));
  expect(answers.filter((answer) => !answer.ok).map((answer) => `${answer.status} ${answer.code} ${answer.message}`)).toEqual([]);
  const sheets = await app.database.query<{ owner_id: string; week: string; total_hours: string }>(
    `select owner_id, period_start::text as week, total_hours from psa_timesheet where psa_project = '${project.id}'`,
  );
  // The timesheet of the week before went with its last hours.
  const expected = team.map(({ id }) => [id, '2026-03-09', 8]);
  expect(sheets.map((sheet) => [sheet.owner_id, sheet.week, Number(sheet.total_hours)]).sort()).toEqual(expected.sort());
});

test('a timesheet made by hand in the same moment as a booking is not a second one', async () => {
  const project = await staffedProject(app, manager, team, 'By hand');
  const week = { psa_project: project.id, period_start: '2026-03-02', period_end: '2026-03-08' };
  await Promise.all(team.flatMap((person) => [person.user.call('POST', '/data/psa_timesheet', week), book(person, project.id, '2026-03-04', 8)]));
  const owners = (await sheetsOf(project.id)).map((sheet) => sheet.owner_id).sort();
  expect(owners).toEqual(team.map((person) => person.id).sort());
});

test('bookings do not undo what the manager changes on the staffing in the same moment', async () => {
  const mondays = Array.from({ length: 12 }, (_, week) => new Date(Date.UTC(2026, 2, 2 + 7 * week)).toISOString().slice(0, 10));
  // One round alone misses the fault often: six people, one after the other, each with twelve new weeks at once.
  const project = await staffedProject(app, manager, team, 'Half the time');
  const rows = await app.database.query<{ id: string; person: string }>(`select id, person from psa_project_member where psa_project = '${project.id}'`);
  for (const person of team) {
    const { id } = rows.find((row) => row.person === person.id)!;
    const bookings = mondays.map((day) => book(person, project.id, day, 1));
    await new Promise((done) => setTimeout(done, 40)); // the bookings are waiting for each other
    expectOk(await manager.user.call('PATCH', `/data/psa_project_member/${id}`, { allocation_percent: 50 }), 'half the time');
    for (const answer of await Promise.all(bookings)) expectOk(answer, 'book');
  }
  const kept = await app.database.query<{ allocation_percent: string }>(
    `select allocation_percent from psa_project_member where psa_project = '${project.id}' and person <> '${manager.id}'`,
  );
  expect(kept.map((row) => Number(row.allocation_percent))).toEqual(Array(6).fill(50));
});

test('who starts a week is not named as the one who last changed the staffing', async () => {
  const project = await staffedProject(app, manager, team, 'Last modified');
  const staffing = () =>
    app.database.query<{ id: string; person: string; updated_at: string; updated_by: string }>(
      `select id, person, updated_at::text, updated_by from psa_project_member where psa_project = '${project.id}' order by id`,
    );
  for (const { id } of await staffing()) {
    expectOk(await manager.user.call('PATCH', `/data/psa_project_member/${id}`, { allocation_percent: 50 }), 'change the staffing');
  }
  const left = await staffing();
  expect(left.map((row) => row.updated_by)).toEqual(Array(7).fill(manager.id));
  // A first week, and a second one that begins when a line is moved into it: both take the turn.
  for (const person of team) {
    const { data } = expectOk(await book(person, project.id, '2026-03-04', 5), 'book');
    expectOk(await book(person, project.id, '2026-03-05', 5), 'book what stays');
    expectOk(await person.user.call('PATCH', `/data/psa_time_entry/${(data.record ?? data).id}`, { entry_date: '2026-03-11' }), 'move');
  }
  expect(await sheetsOf(project.id)).toHaveLength(12);
  expect(await staffing()).toEqual(left);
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
  const { data } = await finance.user.call('GET', `/data/psa_project/${project.id}`);
  expect(Number((data.record ?? data).billable_labor_amount)).toBe(3000);
  const costs = expectOk(await finance.user.call('POST', '/data/psa_project_cost/query', { where: { psa_project: project.id } }), 'cost').data.records;
  expect(costs.map((cost: Record<string, unknown>) => [Number(cost.actual_labor_cost), Number(cost.gross_margin)])).toEqual([[1500, 8500]]);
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
