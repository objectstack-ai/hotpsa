import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp, type User } from '../kit/app';
import { people, staffedProject, type Person } from '../kit/people';

/** The job itself, and what it and *Ask for a Week* do while time is closed. The clock of the server started at 0:10 UTC on a Monday, which is 9:10 in Tokyo, and runs on from there. */
let app: RunningApp;
let finance: Person;
let settings: string;
beforeAll(async () => {
  const shift = Date.parse('2026-03-09T00:10:00Z') - Date.now();
  app = await startApp('test/postgres/reminder.config.ts', {
    settings: { NODE_OPTIONS: `--require ${resolve(import.meta.dirname, '../kit/clock.cjs')}`, TEST_CLOCK_SHIFT: String(shift) },
  });
  [finance] = await people(app, 1, 'psa_finance');
  settings = (await app.database.query<{ id: string }>('select id from psa_settings'))[0].id;
});
afterAll(() => app?.stop());

const close = (day: string) => finance.user.action('psa_settings', 'close_time', { day, waiting: 0 }, settings);
const open = (from: string, through: string) => finance.user.action('psa_settings', 'open_time_again', { from, through }, settings);
const ask = (monday: string, user: User = app.owner) => user.action('psa_person_week', 'remind_for_week', { monday });
const said = ({ status, code, message }: Answer) => [status, code, message];
const closedFor = (day: string) => [
  409, 'RECORD_LOCKED',
  `Time is closed through ${day}, so hours of that week can no longer be entered, and nobody is asked for them any more. What was entered before can still be submitted. To ask for it, have a project accountant open days of that week again.`,
];
const asked = async (week: string) =>
  (await app.database.query<{ person: string }>(`select person from psa_person_week where week_start::date = '${week}' and checked_at is not null order by person`)).map((row) => row.person);
/** What the reminder for a week says to somebody. */
const reminders = async ({ id }: Person, week: string) =>
  (await app.database.query<{ body: string }>(`select body_md as body from sys_inbox_message where user_id = '${id}' and title = 'Your hours of the week from ${week} are not submitted'`)).map((row) => row.body);
const NOTHING = 'If you did not work in that week, open this message and choose Nothing to Book.';

test('the schedule follows the time zone of the company, also when it is changed while the app runs', async () => {
  const [manager] = await people(app, 1, 'psa_project_manager');
  const [member] = await people(app, 1, 'psa_team_member');
  await staffedProject(app, manager, [member], 'By the clock');
  const runs = async () => Number((await app.database.query<{ n: string }>(`select count(*) as n from sys_job_run where job_name = 'psa_timesheet_reminder' and status = 'success'`))[0].n);
  const weeks = () => app.database.query<{ person: string; week: string }>(`select person, week_start::date::text as week from psa_person_week where checked_at is not null`);

  const before = await runs();
  await expect.poll(runs, { timeout: 30_000 }).toBeGreaterThan(before + 1);
  expect(await weeks(), 'in UTC it is not 9 yet').toEqual([]);
  const [{ at }] = await app.database.query<{ at: string }>(`select min(started_at at time zone 'UTC')::date::text as at from sys_job_run`);
  expect(at, 'the clock of the server').toBe('2026-03-09');

  // Every day of the week is closed before it is 9.
  expectOk(await close('2026-03-08'), 'close the whole week');
  // The settings answer beside `/api/v1`.
  expectOk(await app.owner.call('PUT', '/../settings/localization', { timezone: 'Asia/Tokyo' }), 'the time zone');
  // The time zone holds from the next run on.
  const closed = await runs();
  await expect.poll(runs, { timeout: 30_000 }).toBeGreaterThan(closed + 2);
  expect(await weeks(), 'nobody is asked for a week in which every day is closed').toEqual([]);
  expectOk(await open('2026-03-05', '2026-03-08'), 'open Thursday and later');
  // The manager is on the project too.
  const both = [manager.id, member.id].sort().map((person) => ({ person, week: '2026-03-02' }));
  await expect.poll(async () => (await weeks()).sort((a, b) => (a.person < b.person ? -1 : 1)), { timeout: 90_000 }).toEqual(both);
  // Who joins now is not asked for last week any more, and nobody is asked again.
  const [late] = await people(app, 1, 'psa_team_member');
  await staffedProject(app, manager, [late], 'Joined later');
  const later = await runs();
  await expect.poll(runs, { timeout: 30_000 }).toBeGreaterThan(later + 1);
  expect(await weeks()).toHaveLength(2);
  for (const person of [manager, member]) {
    await expect.poll(() => reminders(person, 'March 2, 2026'), { timeout: 30_000 }).toEqual([
      `The days from March 5, 2026 to March 8, 2026 are still open. Book what is missing on them, and submit the week under My Timesheets. The days before are closed. ${NOTHING}`,
    ]);
    expect(await app.database.query(`select id from sys_inbox_message where user_id = '${person.id}'`)).toHaveLength(1);
  }
});

describe('a week that is asked for by hand while time is closed', () => {
  let person: Person;
  let project: string;
  beforeAll(async () => {
    const [manager] = await people(app, 1, 'psa_project_manager');
    [person] = await people(app, 1, 'psa_team_member');
    project = (await staffedProject(app, manager, [person], 'By hand')).id;
  });
  const book = (day: string) => person.user.call('POST', '/data/psa_time_entry', { psa_project: project, entry_date: day, hours: 1 });
  /** From wherever it stands. */
  const closeThrough = async (day: string) => {
    const [{ stands }] = await app.database.query<{ stands: string | null }>('select closed_through::date::text as stands from psa_settings');
    const next = new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);
    if (stands !== null && stands > day) expectOk(await open(next, stands), `open from ${next} on`);
    else if (stands !== day) expectOk(await close(day), `close through ${day}`);
  };

  test('is refused when every day of it is closed, and the sentence names the day', async () => {
    await closeThrough('2026-02-15');
    for (const [monday, week] of [['2026-02-16', '2026-02-09'], ['2026-02-09', '2026-02-02']]) {
      expect(said(await ask(monday)), week).toEqual(closedFor('2026-02-15'));
      expect(await asked(week)).toEqual([]);
    }
    expect((await ask('2026-02-16', finance.user)).status, 'who may not ask is not told more').toBe(403);
  });

  test('is asked for from its last day on, and the reminder names the days on which hours are taken', async () => {
    await closeThrough('2026-02-15');
    expectOk(await ask('2026-02-23'), 'ask for the week after');
    await expect.poll(() => reminders(person, 'February 16, 2026'), { timeout: 30_000 }).toEqual([`Book what is missing, and submit it under My Timesheets. ${NOTHING}`]);

    await closeThrough('2026-02-14');
    expectOk(await ask('2026-02-16'), 'ask');
    await expect.poll(() => reminders(person, 'February 9, 2026'), { timeout: 30_000 }).toEqual([
      `Only February 15, 2026 is still open. Book what is missing on that day, and submit the week under My Timesheets. The days before are closed. ${NOTHING}`,
    ]);
    expect((await book('2026-02-14')).code).toBe('RECORD_LOCKED');
    expectOk(await book('2026-02-15'), 'book on the day that it names');
    await closeThrough('2026-02-15');
    expect(said(await ask('2026-02-16')), 'closed after everybody was asked').toEqual(closedFor('2026-02-15'));

    await closeThrough('2026-02-02');
    expectOk(await ask('2026-02-09'), 'ask');
    await expect.poll(() => reminders(person, 'February 2, 2026'), { timeout: 30_000 }).toEqual([
      `The days from February 3, 2026 to February 8, 2026 are still open. Book what is missing on them, and submit the week under My Timesheets. The days before are closed. ${NOTHING}`,
    ]);
    expect((await book('2026-02-02')).code).toBe('RECORD_LOCKED');
    expectOk(await book('2026-02-03'), 'book on the first day that it names');
  });

  // One row of the database decides both of these, however busy the machine is.
  const waiting = async (calls: number) =>
    expect.poll(async () => (await app.database.query(`select pid from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`)).length, { timeout: 15_000 }).toBe(calls);

  test('is not asked for when it is closed in the same moment, a little earlier', async () => {
    await closeThrough('2026-02-15');
    let closing!: Promise<Answer>;
    let asking!: Promise<Answer>;
    await app.database.atOnce(async (database) => {
      await database.query('select id from psa_settings for update');
      closing = close('2026-03-01');
      await waiting(1);
      asking = ask('2026-03-02');
      await waiting(2);
    });
    expectOk(await closing, 'close');
    expect(said(await asking)).toEqual(closedFor('2026-03-01'));
    expect(await asked('2026-02-23')).toEqual([]);
  });

  test('is closed after the person who is being asked at that moment', async () => {
    await closeThrough('2026-02-22');
    let closing!: Promise<Answer>;
    let asking!: Promise<Answer>;
    const [first] = await app.database.query<{ person: string }>('select person from psa_project_member order by person collate "C" limit 1');
    await app.database.atOnce(async (database) => {
      await database.query(`select id from sys_user where id = '${first.person}' for update`);
      asking = ask('2026-03-02');
      await waiting(1);
      closing = close('2026-03-01');
      await waiting(2);
      const [{ day }] = await app.database.query<{ day: string }>('select closed_through::date::text as day from psa_settings');
      expect(day, 'closing waits').toBe('2026-02-22');
    });
    expectOk(await closing, 'close');
    await asking;
    expect(await asked('2026-02-23')).toContain(first.person);
  });

  test('whose last day is closed before the reminder is sent, reminds nobody', async () => {
    await closeThrough('2026-01-28');
    // No call can be timed to come between the two, so the database closes the week in the moment in which the first person is asked.
    await app.database.query(`create function close_week() returns trigger language plpgsql as $$ begin update psa_settings set closed_through = '2026-02-01'; return null; end $$;
      create trigger close_week after insert on psa_person_week execute function close_week()`);
    try {
      expect(said(await ask('2026-02-02'))).toEqual(closedFor('2026-02-01'));
    } finally {
      await app.database.query('drop trigger close_week on psa_person_week; drop function close_week()');
    }
    expect(await asked('2026-01-26')).toHaveLength(1);
    const runs = () => app.database.query(`select r.status from sys_automation_run r join psa_person_week w on w.id = r.trigger_record_id where r.flow_name = 'timesheet_reminder' and w.week_start::date = '2026-01-26'`);
    await expect.poll(runs, { timeout: 30_000 }).toEqual([{ status: 'completed' }]);
    expect(await app.database.query(`select id from sys_inbox_message where title like '%January 26, 2026%'`)).toEqual([]);
  });
});
