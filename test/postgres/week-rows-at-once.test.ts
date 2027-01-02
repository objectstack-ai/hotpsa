// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { afterAll, beforeAll, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp, type User } from '../kit/app';
import { inPeople, people, staffedProject, type Person } from '../kit/people';

/** My Week while several things happen at once (*Screens* in docs/phases/02/design.md). What one person does is in `week-rows.test.ts`. */
type Row = Record<string, any>;
const ENTRIES = '/data/psa_time_entry';
const plus = (day: string, by: number) => new Date(Date.parse(day) + by * 86_400_000).toISOString().slice(0, 10);
const TODAY = new Date().toISOString().slice(0, 10);
const THIS = plus(TODAY, -((new Date(TODAY).getUTCDay() + 6) % 7));
const LAST = plus(THIS, -7);
const AGAIN = 'The database stopped this operation because it and another one were each waiting for a row the other had locked. It was not carried out and can be sent again.';

let app: RunningApp;
let second: string;
let managers: Person[];
let finance: Person;
beforeAll(async () => {
  app = await startApp('objectstack.config.ts');
  managers = await people(app, 4, 'psa_project_manager');
  [finance] = await people(app, 1, 'psa_finance');
  second = await app.startAnother();
});
afterAll(() => app?.stop());

const rowsOf = async (user: User, week = LAST): Promise<Row[]> =>
  expectOk(await user.call('POST', '/data/psa_week_row/query', { where: { week_start: week }, orderBy: [{ field: 'name', order: 'asc' }] }), 'rows').data.records;
const save = (user: User, rows: Row[], data: Row) =>
  user.call('POST', '/batch', { operations: rows.map((row) => ({ object: 'psa_week_row', action: 'update', id: row.id, data, expectedVersion: row.updated_at })) });
/** The days and totals of all rows that differ from their entries, worked out by the database. */
const wrongRows = () => app.database.query<Row>(`
  with days as (
    select r.id, r.owner_id, r.psa_project_job as job, r.week_start::date + d.n as day, r.total::float as total,
      (array[r.monday, r.tuesday, r.wednesday, r.thursday, r.friday, r.saturday, r.sunday])[d.n + 1] as shown
    from psa_week_row r cross join generate_series(0, 6) as d(n)
  ), both_sides as (
    select days.*, (select coalesce(sum(e.hours), 0)::float from psa_time_entry e where e.owner_id = days.owner_id and e.psa_project_job = days.job and e.entry_date::date = days.day) as booked from days
  )
  select id, day, shown, booked from both_sides where coalesce(shown, '0')::float <> booked
  union all select id, null, total::text, sum(booked) from both_sides group by id, total having coalesce(total, 0) <> sum(booked)`);
/** Entries in a week that has no row for them. */
const withoutRow = () => app.database.query<Row>(`
  select e.id from psa_time_entry e where e.psa_project_job is not null and not exists (
    select 1 from psa_week_row r where r.owner_id = e.owner_id and r.psa_project_job = e.psa_project_job and e.entry_date::date between r.week_start::date and r.week_start::date + 6)`);

test('40 people save their week at once while hours of theirs change elsewhere: every row equals its entries, and who is refused can save again', async () => {
  const team = await people(app, 40, 'psa_team_member');
  for (const person of [...managers, ...team]) await inPeople(app, person);
  // Each is on two of eight projects.
  const projects = await Promise.all(Array.from({ length: 8 }, (_, i) => staffedProject(app, managers[i % 4], team.filter((_, k) => k % 4 === i % 4), `P${i}`)));
  const friday = plus(LAST, 4);
  const elsewhere = await Promise.all(team.map(async ({ user }, k) => expectOk(await user.call('POST', ENTRIES, { psa_project: projects[k % 4].id, entry_date: friday, hours: 1 }), 'book').data));
  const weeks = await Promise.all(team.map(({ user }) => rowsOf(user)));
  expect(weeks.map((rows) => rows.length)).toEqual(team.map(() => 2));

  const answers = await Promise.all(team.flatMap(({ user }, k) => {
    // Half of them through the other server.
    const mine = k % 2 ? user.at(second) : user;
    const entry = (elsewhere[k].record ?? elsewhere[k]).id;
    return [
      save(mine, weeks[k], { monday: '2', tuesday: '1:30' }),
      user.call('PATCH', `${ENTRIES}/${entry}`, { hours: 3 }),
    ];
  }));
  const refused = answers.filter((answer) => !answer.ok);
  for (const { status, code, message } of refused) {
    expect([status, code]).toEqual([409, expect.stringMatching(/^(CONCURRENT_UPDATE|LOCK_CONFLICT)$/)]);
    if (code === 'LOCK_CONFLICT') expect(message).toBe(AGAIN);
  }
  expect(refused.length, 'most went through at once').toBeLessThan(40);
  expect([await wrongRows(), await withoutRow()]).toEqual([[], []]);

  // Loaded again and saved again, all of it is there.
  await Promise.all(team.map(async ({ user }, k) => {
    const entry = (elsewhere[k].record ?? elsewhere[k]).id;
    if (!answers[2 * k + 1].ok) expectOk(await user.call('PATCH', `${ENTRIES}/${entry}`, { hours: 3 }), 'change again');
    if (!answers[2 * k].ok) expectOk(await save(user, await rowsOf(user), { monday: '2', tuesday: '1:30' }), 'save again');
  }));
  expect([await wrongRows(), await withoutRow()]).toEqual([[], []]);
  // Two rows of 2 and 1.5 hours, and the 3 of Friday.
  const sums = await app.database.query<Row>(`select sum(total)::float as total from psa_week_row where week_start::date = '${LAST}' and owner_id in (${team.map(({ id }) => `'${id}'`)}) group by owner_id`);
  expect(sums.map((row) => row.total)).toEqual(team.map(() => 10));
});

test('a second entry for the same person, job and day is refused, also on two servers at once', async () => {
  const [anna] = await people(app, 1, 'psa_team_member');
  const project = await staffedProject(app, managers[0], [anna], 'Twice');
  for (let day = 0; day < 5; day += 1) {
    const answers = await Promise.all([anna.user, anna.user.at(second), anna.user, anna.user.at(second)].map((user, i) =>
      user.call('POST', ENTRIES, { psa_project: project.id, entry_date: plus(LAST, day), hours: i + 1 })));
    expect(answers.filter((answer) => answer.ok)).toHaveLength(1);
    for (const answer of answers.filter((one) => !one.ok)) expect([answer.status, answer.code]).toEqual([409, expect.stringMatching(/^(DUPLICATE_VALUE|UNIQUE_VIOLATION|CONCURRENT_UPDATE)$/)]);
  }
  const entries = await app.database.query<Row>(`select count(*)::int as n from psa_time_entry where owner_id = '${anna.id}'`);
  expect(entries).toEqual([{ n: 5 }]);
  expect(await wrongRows()).toEqual([]);
  // The database itself says no, whatever the app looked at before.
  const copy = (await app.database.query<Row>(`select string_agg(quote_ident(column_name), ',') as columns from information_schema.columns where table_name = 'psa_time_entry' and column_name <> 'id'`))[0].columns;
  await expect(app.database.query(`insert into psa_time_entry (id, ${copy}) select 'copy', ${copy} from psa_time_entry where owner_id = '${anna.id}' limit 1`)).rejects.toThrow(/unique/);
});

test('My Week opened several times at once makes each week once, beside hours that are saved and a job that is given', async () => {
  const [ben] = await people(app, 1, 'psa_team_member');
  const project = await staffedProject(app, managers[0], [ben], 'Opened');
  for (const table of ['psa_week_row where owner_id', 'psa_person_week where person']) await app.database.query(`delete from ${table} = '${ben.id}'`);
  const open = (user: User) => user.action('psa_person_week', 'my_week', {});
  const answers = await Promise.all([open(ben.user), open(ben.user.at(second)), open(ben.user), open(ben.user.at(second)),
    ben.user.call('POST', ENTRIES, { psa_project: project.id, entry_date: LAST, hours: 2 })]);
  for (const answer of answers) expectOk(answer, 'at once');
  const weeks = await app.database.query<Row>(`select week_start::date::text as week from psa_person_week where person = '${ben.id}' order by 1`);
  expect(weeks.map((row) => row.week)).toEqual([LAST, THIS, plus(THIS, 7)]);
  expect((await rowsOf(ben.user)).map((row) => [row.monday, Number(row.total)])).toEqual([['2', 2]]);
  expect((await rowsOf(ben.user, THIS)).length).toBe(1);
});

test('two rows of one week saved by two windows at once, a submission beside them: all of it, or a refusal', async () => {
  const [cleo] = await people(app, 1, 'psa_team_member');
  const project = await staffedProject(app, managers[0], [cleo], 'First');
  await staffedProject(app, managers[1], [cleo], 'Other');
  const [a, b] = await rowsOf(cleo.user);
  const both = await Promise.all([save(cleo.user, [a], { monday: '1' }), save(cleo.user.at(second), [b], { monday: '2' })]);
  for (const answer of both) expectOk(answer, 'save');
  const [{ id }] = await app.database.query<Row>(`select id from psa_timesheet where owner_id = '${cleo.id}' and psa_project = '${project.id}'`);
  const [now] = await rowsOf(cleo.user);
  const [typed, submitted]: Answer[] = await Promise.all([save(cleo.user.at(second), [now], { tuesday: '3' }), cleo.user.call('PATCH', `/data/psa_timesheet/${id}`, { status: 'submitted' })]);
  for (const answer of [typed, submitted]) expect([200, 409], `${answer.status} ${answer.code} ${answer.message}`).toContain(answer.status);
  expect(await wrongRows()).toEqual([]);
  const [{ status, hours }] = await app.database.query<Row>(`select status, total_hours::float as hours from psa_timesheet where id = '${id}'`);
  const [row] = await rowsOf(cleo.user);
  expect([row.status, Number(row.total)]).toEqual([status, hours]);
});

test('time is closed while people save: what is refused is not stored', async () => {
  const team = await people(app, 6, 'psa_team_member');
  await staffedProject(app, managers[0], team, 'Closing');
  const weeks = await Promise.all(team.map(({ user }) => rowsOf(user)));
  const [{ id }] = await app.database.query<Row>('select id from psa_settings');
  const [closed, ...saves] = await Promise.all([
    finance.user.action('psa_settings', 'close_time', { day: plus(LAST, 6), waiting: 0 }, id),
    ...team.map(({ user }, i) => save(user, weeks[i], { monday: '4' })),
  ]);
  expectOk(closed, 'close');
  for (const answer of saves) if (!answer.ok) expect([answer.status, answer.code]).toEqual([409, 'RECORD_LOCKED']);
  expect(await wrongRows()).toEqual([]);
});
