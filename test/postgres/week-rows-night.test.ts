// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { afterAll, beforeAll, expect, test } from 'vitest';
import { expectOk, startApp, type RunningApp } from '../kit/app';
import { people, staffedProject, type Person } from '../kit/people';

/** What the night does with the weeks of people (*Screens*, My Week, in docs/phases/02/design.md). Its job comes every two seconds here. */
type Row = Record<string, any>;
const plus = (day: string, by: number) => new Date(Date.parse(day) + by * 86_400_000).toISOString().slice(0, 10);
const TODAY = new Date().toISOString().slice(0, 10);
const THIS = plus(TODAY, -((new Date(TODAY).getUTCDay() + 6) % 7));
const LAST = plus(THIS, -7);

let app: RunningApp;
let manager: Person;
let anna: Person;
let project: Row;
beforeAll(async () => {
  app = await startApp('test/postgres/reminder.config.ts');
  [manager] = await people(app, 1, 'psa_project_manager');
  [anna] = await people(app, 1, 'psa_team_member');
  project = await staffedProject(app, manager, [anna], 'By night');
  for (const [day, hours] of [[LAST, 4], [plus(LAST, 1), 2]] as const) expectOk(await anna.user.call('POST', '/data/psa_time_entry', { psa_project: project.id, entry_date: day, hours }), 'book');
});
afterAll(() => app?.stop());

const write = (sql: string) => app.database.query(sql);
const row = async (week = LAST) => (await app.database.query<Row>(`select id, name, monday, tuesday, total::float as total, updated_at from psa_week_row where owner_id = '${anna.id}' and week_start::date = '${week}'`))[0];
/** Waits until the job has begun and ended twice from now on. */
const nights = async () => {
  const runs = async () => Number((await app.database.query<Row>(`select count(*) as n from sys_job_run where job_name = 'psa_week_rows_check' and status = 'success'`))[0].n);
  const before = await runs();
  await expect.poll(runs, { timeout: 60_000 }).toBeGreaterThan(before + 1);
};
/** The warning is written once the row is stored, so it may come a moment after it. */
const logged = () => app.serverLog().split('\n').filter((line) => line.includes('A row of My Week did not match'));

test('a row that is right is not written, and nothing is logged', async () => {
  const before = await row();
  await nights();
  expect([await row(), logged()]).toEqual([before, []]);
});

test('a row made wrong by hand in the database is put right, and logged', async () => {
  const { id } = await row();
  await write(`update psa_week_row set monday = '9', total = 11 where id = '${id}'`);
  await expect.poll(async () => { const { monday, tuesday, total } = await row(); return [monday, tuesday, total]; }, { timeout: 60_000 }).toEqual(['4', '2', 6]);
  await expect.poll(() => logged().length, { timeout: 10_000 }).toBe(1);
  for (const part of [anna.id, LAST, project.job, 'monday', 'total']) expect(logged()[0]).toContain(part);
  await write(`delete from psa_week_row where id = '${id}'`);
  await expect.poll(async () => (await row())?.total, { timeout: 60_000 }).toBe(6);
  await expect.poll(() => logged().length, { timeout: 10_000 }).toBe(2);
});

test('a timesheet that was rejected or sent back and was left without hours goes', async () => {
  const [{ id: staffed }] = await app.database.query<Row>(`select psa_project as id from psa_timesheet where owner_id = '${anna.id}' limit 1`);
  const { id } = await anna.user.create('psa_timesheet', { psa_project: staffed, period_start: plus(THIS, -70) });
  const { id: back } = await anna.user.create('psa_timesheet', { psa_project: staffed, period_start: plus(THIS, -84) });
  const { id: kept } = await anna.user.create('psa_timesheet', { psa_project: staffed, period_start: plus(THIS, -77) });
  await write(`update psa_timesheet set status = 'rejected' where id = '${id}'`);
  await write(`update psa_timesheet set sent_back_reason = 'Wrong job' where id = '${back}'`);
  const there = async () => (await app.database.query<Row>(`select id from psa_timesheet where id in ('${id}', '${back}', '${kept}')`)).map((one) => one.id);
  await expect.poll(there, { timeout: 60_000 }).toEqual([kept]);
});

test('hours from before My Week name their week after a night, also on a closed day, and nothing else of them changes', async () => {
  const entries = () => app.database.query<Row>(`select id, hours::float, entry_date::date::text as day, psa_person_week as week from psa_time_entry where owner_id = '${anna.id}' order by entry_date`);
  const before = await entries();
  expect(before.every((one) => one.week)).toBe(true);
  await write(`update psa_settings set closed_through = '${LAST}'`);
  await write(`update psa_time_entry set psa_person_week = null where owner_id = '${anna.id}'`);
  await expect.poll(entries, { timeout: 60_000 }).toEqual(before);
  await write('update psa_settings set closed_through = null');
});

test('another name of a project is taken over without a word in the log', async () => {
  const before = logged().length;
  expectOk(await manager.user.call('PATCH', `/data/psa_project/${project.id}`, { name: 'By day' }), 'rename');
  await expect.poll(async () => (await row()).name, { timeout: 60_000 }).toBe('By day · By night job');
  expect(logged()).toHaveLength(before);
});

test('the next weeks are made for whoever is active, and for nobody else', async () => {
  const [gone] = await people(app, 1, 'psa_team_member');
  await staffedProject(app, manager, [gone], 'Leaving');
  const [{ id }] = await app.database.query<Row>(`select id from psa_person where "user" = '${gone.id}'`);
  const [finance] = await people(app, 1, 'psa_finance');
  expectOk(await finance.user.call('PATCH', `/data/psa_person/${id}`, { active: false }), 'inactive');
  const who = `('${anna.id}', '${gone.id}')`;
  await app.database.atOnce(async (database) => {
    await database.query(`delete from psa_week_row where owner_id in ${who} and week_start::date >= '${THIS}'`);
    await database.query(`delete from psa_person_week where person in ${who} and week_start::date >= '${THIS}'`);
  });
  await nights();
  const weeks = await app.database.query<Row>(`select person, week_start::date::text as week from psa_person_week where person in ${who} and week_start::date >= '${THIS}' order by 2`);
  expect(weeks).toEqual([THIS, plus(THIS, 7)].map((week) => ({ person: anna.id, week })));
  expect((await row(THIS)).total).toBe(0);
});
