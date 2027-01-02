import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp, type User } from '../kit/app';
import { inPeople, people, staffedProject, type Person } from '../kit/people';

/** Who is asked on Monday for the hours of last week, and who says that there was nothing to book (rule 30 of the design). */
type Row = Record<string, any>;
const WEEKS = '/data/psa_person_week';
const SHEETS = '/data/psa_timesheet';
/** The week that is asked for, and the Monday after it. */
const [WEEK, WEDNESDAY, MONDAY] = ['2026-03-02', '2026-03-04', '2026-03-09'];

let app: RunningApp;
let manager: Person;
let other: Person;
let lead: Person;
let finance: Person;

const recordOf = (answer: Answer): Row => answer.data.record ?? answer.data;
const book = (person: Person, project: string, day = WEDNESDAY, hours = 8) =>
  person.user.call('POST', '/data/psa_time_entry', { psa_project: project, entry_date: day, hours });
const sheetOf = async (person: Person, project: string) =>
  (await app.database.query<Row>(`select id from psa_timesheet where owner_id = '${person.id}' and psa_project = '${project}' order by period_start desc`))[0].id as string;
const submit = async (person: Person, project: string) =>
  expectOk(await person.user.call('PATCH', `${SHEETS}/${await sheetOf(person, project)}`, { status: 'submitted' }), 'submit');
const weekOf = async (person: Person, week = WEEK): Promise<Row | undefined> =>
  (await app.database.query<Row>(
    `select id, owner_id, name, not_submitted, all_submitted, nothing_to_book, nothing_set_by, missing_in_people, checked_at, reminded_at
     from psa_person_week where person = '${person.id}' and week_start::date = '${week}'`,
  ))[0];
const ask = (user: User, monday = MONDAY) => user.action('psa_person_week', 'remind_for_week', { monday });
const member = async (known = true) => {
  const [person] = await people(app, 1, 'psa_team_member');
  if (known) await inPeople(app, person);
  return person;
};
const nothing = (by: Person, person: Person, week = WEEK) => by.user.call('POST', WEEKS, { person: person.id, week_start: week, nothing_to_book: true });
/** The weeks that somebody finds on their list Not Submitted, by person. */
const listOf = async (user: User, week = WEEK) =>
  (expectOk(await user.call('POST', `${WEEKS}/query`, { where: { not_submitted: true, week_start: week } }), 'list').data.records as Row[]).map((row) => row.person);
const noticesOf = (person: Person) =>
  app.database.query<Row>(`select title, body_md, action_url from sys_inbox_message where user_id = '${person.id}' and title like 'Your hours of the week%'`);

beforeAll(async () => {
  app = await startApp('objectstack.config.ts');
  [manager, other] = await people(app, 2, 'psa_project_manager');
  [lead] = await people(app, 1, 'psa_delivery_lead');
  [finance] = await people(app, 1, 'psa_finance');
});
afterAll(() => app?.stop());

describe('on Monday', () => {
  const who = {} as Record<'done' | 'draft' | 'none' | 'inactive' | 'idle' | 'unknown' | 'rejected' | 'half' | 'free', Person>;
  let project: string;
  let second: string;
  beforeAll(async () => {
    for (const name of ['done', 'draft', 'none', 'inactive', 'idle', 'rejected', 'half', 'free'] as const) who[name] = await member();
    who.unknown = await member(false);
    const { idle, unknown, ...staffed } = who;
    project = (await staffedProject(app, manager, Object.values(staffed), 'Monday')).id;
    // Nobody is put on a job before they are in People, and this one is on the team without one.
    await manager.user.create('psa_project_member', { psa_project: project, person: unknown.id, responsibility: 'consultant' });
    second = (await staffedProject(app, other, [who.half], 'Second')).id;
    const held = (await staffedProject(app, manager, [idle], 'On hold')).id;
    expectOk(await manager.user.call('PATCH', `/data/psa_project/${held}`, { status: 'on_hold' }), 'hold');
    expectOk(await manager.user.call('POST', '/data/psa_project', { name: 'Draft', kind: 'internal', project_manager: manager.id }), 'a draft');

    for (const person of [who.done, who.draft, who.rejected, who.half]) expectOk(await book(person, project), 'book');
    expectOk(await book(who.half, second), 'book');
    for (const person of [who.done, who.rejected, who.half]) await submit(person, project);
    const [request] = await app.database.query<Row>(`select id from sys_approval_request where record_id = '${await sheetOf(who.rejected, project)}'`);
    expectOk(await manager.user.call('POST', `/approvals/requests/${request.id}/reject`, { comment: 'Thursday is missing' }), 'reject');
    const [{ id }] = await app.database.query<Row>(`select id from psa_person where "user" = '${who.inactive.id}'`);
    expectOk(await lead.user.call('PATCH', `/data/psa_person/${id}`, { active: false }), 'inactive');
    expectOk(await nothing(who.free, who.free), 'nothing to book');
    const answer = await ask(app.owner);
    expect(answer.ok, `${answer.status} ${answer.code} ${answer.message}\n${app.serverLog().slice(-4000)}`).toBe(true);
  });

  test('whoever has hours that are not submitted, or none at all, is missing, and nobody else', async () => {
    const missing = Object.fromEntries(await Promise.all(Object.entries(who).map(async ([name, person]) => [name, (await weekOf(person))?.not_submitted ?? null])));
    expect(missing).toEqual({ done: false, draft: true, none: true, inactive: null, idle: null, unknown: true, rejected: true, half: true, free: false });
    expect(await weekOf(who.done)).toMatchObject({ all_submitted: true, missing_in_people: false, owner_id: who.done.id });
  });

  test('they are reminded once, and the others not', async () => {
    await expect.poll(async () => (await noticesOf(who.none)).length, { timeout: 30_000 }).toBe(1);
    await Promise.all([ask(app.owner), ask(app.owner), ask(app.owner)]);
    expectOk(await book(who.draft, project, '2026-03-05', 1), 'book more');
    await new Promise((done) => setTimeout(done, 3_000));
    const counts = Object.fromEntries(await Promise.all(Object.entries(who).map(async ([name, person]) => [name, (await noticesOf(person)).length])));
    expect(counts).toEqual({ done: 0, draft: 1, none: 1, inactive: 0, idle: 0, unknown: 1, rejected: 1, half: 1, free: 0 });
    expect((await noticesOf(who.none))[0].title).toBe('Your hours of the week from March 2, 2026 are not submitted');
  });

  test('there is one row for each person and week', async () => {
    const rows = await app.database.query<Row>(`select person from psa_person_week where week_start::date = '${WEEK}' group by person having count(*) > 1`);
    expect(rows).toEqual([]);
  });

  test('Not Submitted shows them to the manager of their project, and to no other one', async () => {
    const all = [who.draft, who.none, who.unknown, who.rejected, who.half].map((person) => person.id);
    const ofTheirs = (ids: string[]) => ids.filter((id) => Object.values(who).some((person) => person.id === id)).sort();
    expect(ofTheirs(await listOf(manager.user))).toEqual([...all].sort());
    expect(ofTheirs(await listOf(other.user))).toEqual([who.half.id]);
    for (const user of [lead.user, finance.user, app.owner]) expect(ofTheirs(await listOf(user))).toEqual([...all].sort());
    expect(await listOf(who.none.user)).toEqual([who.none.id]);
    expect(await listOf(who.done.user)).toEqual([]);
  });

  test('somebody who is staffed but not in People is marked, until they are added', async () => {
    expect(await weekOf(who.unknown)).toMatchObject({ missing_in_people: true, not_submitted: true });
    // Also in a week that is off the list.
    expectOk(await nothing(who.unknown, who.unknown, '2026-02-23'), 'nothing to book');
    expect(await weekOf(who.unknown, '2026-02-23')).toMatchObject({ missing_in_people: true });
    await finance.user.create('psa_person', { user: who.unknown.id });
    expect(await weekOf(who.unknown)).toMatchObject({ missing_in_people: false, not_submitted: true });
    expect(await weekOf(who.unknown, '2026-02-23')).toMatchObject({ missing_in_people: false });
  });

  test('who submits the rest later leaves the list, and who recalls it comes back without another reminder', async () => {
    await submit(who.half, second);
    expect(await weekOf(who.half)).toMatchObject({ not_submitted: false, all_submitted: true });
    const [request] = await app.database.query<Row>(`select id from sys_approval_request where status = 'pending' and record_id = '${await sheetOf(who.half, second)}'`);
    expectOk(await who.half.user.call('POST', `/approvals/requests/${request.id}/recall`, {}), 'recall');
    await expect.poll(async () => (await weekOf(who.half))?.not_submitted, { timeout: 20_000 }).toBe(true);
    expect(await noticesOf(who.half)).toHaveLength(1);
  });

  test('who had submitted on Monday and recalls it later comes onto the list, and is not reminded', async () => {
    const sheet = await sheetOf(who.done, project);
    const [request] = await app.database.query<Row>(`select id from sys_approval_request where status = 'pending' and record_id = '${sheet}'`);
    expectOk(await who.done.user.call('POST', `/approvals/requests/${request.id}/recall`, {}), 'recall');
    await expect.poll(async () => (await weekOf(who.done))?.not_submitted, { timeout: 20_000 }).toBe(true);
    await new Promise((done) => setTimeout(done, 2_000));
    expect(await noticesOf(who.done)).toHaveLength(0);
    // Without its hours and its timesheet it is a week in which nothing was booked.
    await submit(who.done, project);
    expect(await weekOf(who.done)).toMatchObject({ all_submitted: true, not_submitted: false });
  });

  test('deleted hours and deleted timesheets count no longer', async () => {
    const person = await member();
    await staffedProject(app, manager, [person], 'Deleted').then(async ({ id }) => {
      const kept = recordOf(expectOk(await book(person, id, WEDNESDAY, 2), 'book'));
      await submit(person, id);
      expectOk(await ask(app.owner), 'ask');
      expect(await weekOf(person)).toMatchObject({ all_submitted: true, not_submitted: false });
      const sheet = await sheetOf(person, id);
      const [request] = await app.database.query<Row>(`select id from sys_approval_request where record_id = '${sheet}'`);
      expectOk(await person.user.call('POST', `/approvals/requests/${request.id}/recall`, {}), 'recall');
      await expect.poll(async () => (await weekOf(person))?.not_submitted, { timeout: 20_000 }).toBe(true);
      // Hours refuse Nothing to Book until the last of them is gone: with the timesheet, or one by one.
      const { id: week } = (await weekOf(person))!;
      const say = () => person.user.call('PATCH', `${WEEKS}/${week}`, { nothing_to_book: true });
      expect((await say()).status).toBe(400);
      expectOk(await person.user.call('DELETE', `/data/psa_time_entry/${kept.id}`), 'delete the hours');
      expectOk(await say(), 'nothing to book');
      expect(await weekOf(person)).toMatchObject({ nothing_to_book: true, not_submitted: false });
      const moved = recordOf(expectOk(await book(person, id, '2026-03-12', 2), 'book in the week after'));
      expect(await weekOf(person)).toMatchObject({ nothing_to_book: true });
      expectOk(await person.user.call('PATCH', `/data/psa_time_entry/${moved.id}`, { entry_date: WEDNESDAY }), 'move here');
      expect(await weekOf(person)).toMatchObject({ nothing_to_book: false, not_submitted: true });
    });
  });

  test('submitted hours that are left make the week complete when the draft beside them is deleted or moved', async () => {
    const person = await member();
    const [one, two] = await Promise.all(['Kept', 'Dropped'].map((name) => staffedProject(app, manager, [person], name)));
    expectOk(await book(person, one.id), 'book');
    await submit(person, one.id);
    for (const leave of ['hours', 'move', 'timesheet'] as const) {
      const entry = recordOf(expectOk(await book(person, two.id, WEDNESDAY, 1), 'book'));
      if (leave === 'hours') expectOk(await ask(app.owner), 'ask');
      expect((await weekOf(person))?.not_submitted, leave).toBe(true);
      if (leave === 'hours') expectOk(await person.user.call('DELETE', `/data/psa_time_entry/${entry.id}`), 'delete');
      if (leave === 'move') expectOk(await person.user.call('PATCH', `/data/psa_time_entry/${entry.id}`, { entry_date: '2026-03-25' }), 'move');
      if (leave === 'timesheet') {
        const [{ id }] = await app.database.query<Row>(`select psa_timesheet as id from psa_time_entry where id = '${entry.id}'`);
        expectOk(await person.user.call('DELETE', `${SHEETS}/${id}`), 'delete');
      }
      expect(await weekOf(person), leave).toMatchObject({ all_submitted: true, not_submitted: false });
    }
    // And what an administrator brings back from the recycle bin counts again. Hours they bring back only to a timesheet that they created.
    const back = async (object: string, id: string, first = async () => {}) => {
      const bin = expectOk(await app.owner.call('DELETE', `/data/${object}/${id}`), 'delete').data.recycleBinEntryId;
      expect(await weekOf(person), `${object} deleted`).toMatchObject({ all_submitted: true, not_submitted: false });
      await first();
      expectOk(await app.owner.call('POST', `/data/${object}/recycle-bin/${bin}/restore`, {}), 'restore');
      await expect.poll(async () => (await weekOf(person))?.not_submitted, { message: `${object} restored`, timeout: 10_000 }).toBe(true);
    };
    const { id: sheet } = await app.owner.create('psa_timesheet', { owner_id: person.id, psa_project: two.id, period_start: WEEK, period_end: '2026-03-08' });
    const { id: entry } = await app.owner.create('psa_time_entry', { psa_timesheet: sheet, psa_project: two.id, entry_date: WEDNESDAY, hours: 1 });
    // The timesheet went with its last hours, so it comes back before them.
    await back('psa_time_entry', entry, async () => {
      const { data } = expectOk(await app.owner.call('GET', `${SHEETS}/recycle-bin`), 'the recycle bin');
      const gone = (data.entries ?? data.records ?? data).find((one: Row) => (one.recordId ?? one.record_id) === sheet);
      expectOk(await app.owner.call('POST', `${SHEETS}/recycle-bin/${gone.id ?? gone.recycleBinEntryId}/restore`, {}), 'restore the timesheet');
    });
    await back('psa_timesheet', sheet);
  });

  test('a timesheet that comes back waits for the settings before it holds the person, as every booking does', async () => {
    const person = await member();
    const { id: project } = await staffedProject(app, manager, [person], 'Comes back');
    expectOk(await book(person, project), 'book');
    const sheet = await sheetOf(person, project);
    const bin = expectOk(await person.user.call('DELETE', `${SHEETS}/${sheet}`), 'delete').data.recycleBinEntryId;
    let answer!: Promise<Answer>;
    await app.database.atOnce(async (database) => {
      await database.query(`select id from psa_settings for no key update`);
      answer = app.owner.call('POST', `${SHEETS}/recycle-bin/${bin}/restore`, {});
      await expect.poll(() => app.database.query(`select pid from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`), { timeout: 10_000 }).not.toEqual([]);
      expect(await database.query(`select id from sys_user where id = '${person.id}' for no key update skip locked`), 'the person is free').toHaveLength(1);
    });
    expect((await answer).status).not.toBe(500);
  });

  test('a week that was there before Monday is asked for too', async () => {
    const person = await member();
    await staffedProject(app, manager, [person], 'There before');
    const { id } = recordOf(expectOk(await nothing(person, person), 'nothing to book'));
    expectOk(await person.user.call('PATCH', `${WEEKS}/${id}`, { nothing_to_book: false }), 'taken away');
    expect(await weekOf(person)).toMatchObject({ not_submitted: false, checked_at: null });
    expectOk(await ask(app.owner), 'ask');
    expect(await weekOf(person)).toMatchObject({ id, not_submitted: true });
    await expect.poll(async () => (await noticesOf(person)).length, { timeout: 30_000 }).toBe(1);
  });

  test('who becomes inactive leaves the list, and comes back with them', async () => {
    const [{ id }] = await app.database.query<Row>(`select id from psa_person where "user" = '${who.none.id}'`);
    for (const active of [false, true]) {
      expectOk(await lead.user.call('PATCH', `/data/psa_person/${id}`, { active }), 'change');
      expect((await weekOf(who.none))?.not_submitted).toBe(active);
    }
  });

  test('only an administrator starts it by hand, and only for a Monday that has come', async () => {
    for (const person of [manager, lead, finance, who.done]) expect((await ask(person.user)).status).toBe(403);
    for (const monday of ['2026-03-10', '2126-03-04', '']) {
      const answer = await ask(app.owner, monday);
      expect([answer.ok, answer.status], monday).toEqual([false, 400]);
    }
  });
});

describe('nothing to book', () => {
  let person: Person;
  let project: string;
  beforeAll(async () => {
    person = await member();
    project = (await staffedProject(app, manager, [person], 'Quiet')).id;
  });
  const set = (by: Person, id: string, nothing_to_book: boolean) => by.user.call('PATCH', `${WEEKS}/${id}`, { nothing_to_book });
  const weekNo = (n: number) => new Date(Date.UTC(2026, 3, 6 + 7 * n)).toISOString().slice(0, 10);

  test('the person, the manager of their project and a delivery lead say it, and it says who', async () => {
    for (const [n, by] of [person, manager, lead].entries()) {
      const { id } = recordOf(expectOk(await nothing(by, person, weekNo(n)), 'set'));
      expect(await weekOf(person, weekNo(n))).toMatchObject({ id, owner_id: person.id, nothing_to_book: true, nothing_set_by: by.id, not_submitted: false });
      expectOk(await set(person, id, false), 'the person takes it away');
      expect(await weekOf(person, weekNo(n))).toMatchObject({ nothing_to_book: false, nothing_set_by: null });
      expectOk(await set(by, id, true), 'set again');
      expect(await weekOf(person, weekNo(n))).toMatchObject({ nothing_to_book: true, nothing_set_by: by.id });
    }
  });

  test('whoever may not is not told whether the week is there', async () => {
    const [stranger] = await people(app, 1, 'psa_team_member');
    const said = async (by: Person, week: string) => {
      const { status, code, message } = await nothing(by, person, week);
      return { status, code, message };
    };
    for (const by of [stranger, other, finance]) {
      const there = await said(by, weekNo(0));
      expect(there.status).toBe(403);
      expect(there).toEqual(await said(by, weekNo(15)));
    }
  });

  test('the manager does while the project is active, and no longer once it is on hold', async () => {
    const one = await member();
    const { id } = await staffedProject(app, other, [one], 'Held');
    const row = recordOf(expectOk(await nothing(other, one, weekNo(0)), 'set'));
    expectOk(await other.user.call('PATCH', `/data/psa_project/${id}`, { status: 'on_hold' }), 'hold');
    expect((await nothing(other, one, weekNo(1))).status).toBe(403);
    expect((await set(other, row.id, false)).ok).toBe(false);
    expect((await other.user.call('GET', `${WEEKS}/${row.id}`)).status).toBe(404);
    expectOk(await other.user.call('PATCH', `/data/psa_project/${id}`, { status: 'active' }), 'go on');
    expectOk(await set(other, row.id, false), 'take it away');
  });

  test('a week without Nothing to Book is not added by hand, and not even an administrator gives one to somebody else', async () => {
    const made = await person.user.call('POST', WEEKS, { person: person.id, week_start: weekNo(16) });
    expect([made.status, made.message]).toEqual([400, 'Tick Nothing to Book. Every other week comes here by itself.']);
    const { id } = (await weekOf(person, weekNo(0)))!;
    expect((await app.owner.call('PATCH', `${WEEKS}/${id}`, { owner_id: other.id })).ok).toBe(false);
    expect(await weekOf(person, weekNo(0))).toMatchObject({ owner_id: person.id });
  });

  test('who holds something else beside Project Manager keeps what that opens, and no more', async () => {
    const { id } = (await weekOf(person, weekNo(0)))!;
    const give = async (user: User, position: string): Promise<Person> => {
      const [{ id: user_id }] = await app.database.query<{ id: string }>(`select id from sys_user where email = '${user.email}'`);
      expectOk(await app.owner.call('POST', '/data/sys_user_position', { user_id, position }), 'position');
      return { user, id: user_id } as Person;
    };
    const reads = async (one: Person) => (await one.user.call('GET', `${WEEKS}/${id}`)).ok;
    const [director, accountant, plain, ofTheOrganization] = await people(app, 4, 'psa_project_manager');
    await give(director.user, 'psa_delivery_lead');
    await give(accountant.user, 'psa_finance');
    const [directly, readsDirectly] = [(await app.users(1, 'psa_delivery_lead'))[0], (await app.users(1, 'psa_finance'))[0]];
    const [admin] = await app.users(1, 'admin_full_access');
    const [row] = await app.database.query<Row>(`select id, organization_id from sys_member where user_id = '${ofTheOrganization.id}'`);
    expectOk(await app.owner.call('POST', '/auth/organization/update-member-role', { memberId: row.id, organizationId: row.organization_id, role: 'admin' }), 'administrator of the organization');
    for (const [who, one, [sees, says]] of [
      ['a manager', plain, [false, false]],
      ['and director', director, [true, true]],
      ['and accountant', accountant, [true, false]],
      // Who changes what goes by the position, here as for the other buttons of the app.
      ['and director by the set alone', await give(directly, 'psa_project_manager'), [true, false]],
      ['and accountant by the set alone', await give(readsDirectly, 'psa_project_manager'), [true, false]],
      ['and administrator', await give(admin, 'psa_project_manager'), [true, true]],
      ['and administrator of the organization alone', ofTheOrganization, [false, false]],
    ] as [string, Person, [boolean, boolean]][]) {
      expect([await reads(one), (await set(one, id, true)).ok], who).toEqual([sees, says]);
      if (!says) expect((await nothing(one, person, weekNo(14))).status, who).toBe(403);
    }
  });

  test('nobody else does', async () => {
    const [stranger] = await people(app, 1, 'psa_team_member');
    const { id } = (await weekOf(person, weekNo(0)))!;
    for (const by of [stranger, other, finance]) {
      const made = await nothing(by, person, weekNo(5));
      expect([made.status, made.ok]).toEqual([403, false]);
      expect((await set(by, id, false)).ok).toBe(false);
    }
    expect(await weekOf(person, weekNo(5))).toBeUndefined();
    expect(await weekOf(person, weekNo(0))).toMatchObject({ nothing_to_book: true });
  });

  test('what the row says beside that, and whose it is, nobody writes', async () => {
    const before = await weekOf(person, weekNo(0));
    const forged = { all_submitted: true, not_submitted: true, missing_in_people: true, nothing_set_by: other.id, checked_at: '2026-01-01T00:00:00Z', reminded_at: '2026-01-01T00:00:00Z' };
    for (const by of [person, manager, lead]) {
      await by.user.call('PATCH', `${WEEKS}/${before!.id}`, forged);
      for (const change of [{ person: other.id }, { owner_id: other.id }, { week_start: weekNo(9) }]) expect((await by.user.call('PATCH', `${WEEKS}/${before!.id}`, change)).ok, JSON.stringify(change)).toBe(false);
      expect(await weekOf(person, weekNo(0))).toEqual(before);
    }
    expectOk(await person.user.call('POST', WEEKS, { person: person.id, week_start: weekNo(6), nothing_to_book: true, ...forged }), 'create');
    expect(await weekOf(person, weekNo(6))).toMatchObject({ all_submitted: false, not_submitted: false, missing_in_people: false, nothing_set_by: person.id, checked_at: null, reminded_at: null });
  });

  test('a day in the week is taken as its Monday, and the week stands there once', async () => {
    expectOk(await nothing(person, person, '2026-06-04'), 'a Thursday');
    expect(await weekOf(person, '2026-06-01')).toMatchObject({ nothing_to_book: true });
    const again = await nothing(person, person, '2026-06-07');
    expect([again.status, again.message]).toEqual([409, 'This week is there already. Open it, and choose Nothing to Book there.']);
  });

  test('it can be said for the next week, and not for the one after', async () => {
    const day = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
    // The next week is there already for somebody who works on a project, and who is not in People yet creates it.
    const [next] = await app.database.query<Row>(`select id from psa_person_week where person = '${person.id}' and week_start::date > '${day(0)}'`);
    expectOk(await set(person, next.id, true), 'next week');
    const idle = await member(false);
    expectOk(await nothing(idle, idle, day(7)), 'next week of somebody new');
    const answer = await nothing(person, person, day(14));
    expect([answer.status, answer.message]).toEqual([400, 'This can be said for past weeks, this week and the next one.']);
  });

  test('hours in the week refuse it, and hours that are booked after it take it away', async () => {
    const [busy, quiet] = [weekNo(11), weekNo(12)];
    const { id } = recordOf(expectOk(await book(person, project, busy, 1), 'book'));
    const refused = await set(person, (await weekOf(person, busy))!.id as string, true);
    expect([refused.status, refused.message]).toEqual([400, 'There are hours in this week, so there was something to book. Delete them first if they are wrong.']);
    const week = recordOf(expectOk(await nothing(person, person, quiet), 'set'));
    // Moved there from the other week, and then away again: it does not come back by itself.
    expectOk(await person.user.call('PATCH', `/data/psa_time_entry/${id}`, { entry_date: quiet }), 'move');
    expect(await weekOf(person, quiet)).toMatchObject({ nothing_to_book: false, nothing_set_by: null });
    expect((await set(person, week.id, true)).ok).toBe(false);
    expectOk(await person.user.call('DELETE', `/data/psa_time_entry/${id}`), 'delete');
    expectOk(await set(person, week.id, true), 'set');
    expectOk(await book(person, project, quiet, 1), 'book');
    expect(await weekOf(person, quiet)).toMatchObject({ nothing_to_book: false });
  });

  test('hours and Nothing to Book in the same moment never stand together', async () => {
    const team = await Promise.all(Array.from({ length: 6 }, () => member()));
    const busy = (await staffedProject(app, manager, team, 'Same moment')).id;
    for (let round = 0; round < 4; round += 1) {
      const week = weekNo(20 - round);
      const answers = await Promise.all(team.flatMap((one, n) => [
        new Promise((done) => setTimeout(done, (n * 7 * round) % 60)).then(() => nothing(one, one, week)),
        new Promise((done) => setTimeout(done, (n * 5) % 40)).then(() => book(one, busy, week, 1)),
      ]));
      for (const [n, answer] of answers.entries()) if (n % 2 === 1) expectOk(answer, 'book');
      const wrong = await app.database.query<Row>(
        `select w.id from psa_person_week w join psa_timesheet s on s.owner_id = w.person and s.period_start = w.week_start join psa_time_entry e on e.psa_timesheet = s.id where w.nothing_to_book and w.week_start::date = '${week}'`,
      );
      expect(wrong).toEqual([]);
    }
  });
});

describe('the schedule', () => {
  test('is armed for every quarter of an hour in which it can be Monday somewhere', async () => {
    const jobs = await app.database.query<Row>(`select * from sys_job where name = 'psa_timesheet_reminder'`);
    expect(jobs).toEqual([expect.objectContaining({ active: true, schedule_type: 'cron', schedule_expression: '*/15 * * * 0-2', timezone: 'UTC' })]);
  });
});

describe('several things at once', () => {
  test('two servers that ask in the same moment remind everybody once', async () => {
    const team = await Promise.all(Array.from({ length: 4 }, () => member()));
    await staffedProject(app, manager, team, 'Two servers');
    const second = await app.startAnother();
    const answers = await Promise.all([ask(app.owner), ask(app.owner.at(second)), ask(app.owner), ask(app.owner.at(second))]);
    for (const answer of answers) expectOk(answer, 'ask');
    await expect.poll(async () => (await Promise.all(team.map(noticesOf))).map((one) => one.length), { timeout: 30_000 }).toEqual([1, 1, 1, 1]);
    await new Promise((done) => setTimeout(done, 3_000));
    expect((await Promise.all(team.map(noticesOf))).map((one) => one.length)).toEqual([1, 1, 1, 1]);
    await app.kill(second);
  });

  test('timesheets of one week that are submitted in the same moment leave nobody on the list', async () => {
    const team = await Promise.all(Array.from({ length: 5 }, () => member()));
    const projects: string[] = [];
    for (const name of ['One', 'Two', 'Three']) projects.push((await staffedProject(app, manager, team, name)).id);
    for (const person of team) for (const project of projects) expectOk(await book(person, project), 'book');
    expectOk(await ask(app.owner), 'ask');
    for (const person of team) expect((await weekOf(person))?.not_submitted).toBe(true);
    await Promise.all(team.flatMap((person) => projects.map((project) => submit(person, project))));
    for (const person of team) expect(await weekOf(person)).toMatchObject({ not_submitted: false, all_submitted: true });
  });

  test('a project is handed over, put on hold and staffed as fast after years of weeks', async () => {
    const team = await Promise.all(Array.from({ length: 12 }, () => member()));
    const { id } = await staffedProject(app, manager, team, 'For years');
    expectOk(await ask(app.owner), 'ask');
    /** The week that was asked about, and the last, this and the next one, which are made when somebody gets a job. */
    const WEEKS_AHEAD = 4;
    const columns = (await app.database.query<Row>(`select column_name as name from information_schema.columns where table_name = 'psa_person_week' and column_name not in ('id', 'week_start')`))
      .map(({ name }) => `"${name}"`).join(', ');
    await app.database.query(
      `insert into psa_person_week (id, week_start, ${columns}) select md5(w.id || n), w.week_start - n * 7, ${columns}
       from psa_person_week w, generate_series(1, 150) n where w.week_start::date = '${WEEK}' and w.person in (${team.map((one) => `'${one.id}'`).join(', ')})`,
    );
    const count = async (user: User) => {
      const where = { person: { $in: team.map((one) => one.id) } };
      return Number(expectOk(await user.call('POST', `${WEEKS}/query`, { where, aggregations: [{ function: 'count', alias: 'n' }] }), 'count').data.records[0]?.n ?? 0);
    };
    expect([await count(manager.user), await count(other.user)]).toEqual([12 * (WEEKS_AHEAD + 150), 0]);
    const start = Date.now();
    expectOk(await manager.user.call('PATCH', `/data/psa_project/${id}`, { project_manager: other.id }), 'hand over');
    expect([await count(manager.user), await count(other.user)]).toEqual([0, 12 * (WEEKS_AHEAD + 150)]);
    for (const status of ['on_hold', 'active']) expectOk(await other.user.call('PATCH', `/data/psa_project/${id}`, { status }), status);
    const [row] = await app.database.query<Row>(`select id from psa_project_member where psa_project = '${id}' and person = '${team[0].id}'`);
    expectOk(await other.user.call('DELETE', `/data/psa_project_member/${row.id}`), 'take off the team');
    expect(await count(other.user)).toBe(11 * (WEEKS_AHEAD + 150));
    expect(Date.now() - start).toBeLessThan(10_000);
  });

  test('a new manager sees the weeks at once and the one before no longer, also while everybody books', async () => {
    const team = await Promise.all(Array.from({ length: 5 }, () => member()));
    const project = (await staffedProject(app, manager, team, 'Handed over')).id;
    expectOk(await ask(app.owner), 'ask');
    const mine = async (user: User) => (await listOf(user)).filter((id) => team.some((person) => person.id === id)).length;
    expect([await mine(manager.user), await mine(other.user)]).toEqual([5, 0]);
    const answers = await Promise.all([
      manager.user.call('PATCH', `/data/psa_project/${project}`, { project_manager: other.id }),
      ...team.flatMap((person) => ['2026-03-02', '2026-03-03', '2026-03-10'].map((day) => book(person, project, day, 1))),
    ]);
    for (const answer of answers) expectOk(answer, 'save');
    expect([await mine(manager.user), await mine(other.user)]).toEqual([0, 5]);
    const { id } = (await weekOf(team[0]))!;
    expect((await manager.user.call('GET', `${WEEKS}/${id}`)).status).toBe(404);
    expect((await manager.user.call('PATCH', `${WEEKS}/${id}`, { nothing_to_book: true })).ok).toBe(false);

    const [row] = await app.database.query<Row>(`select id from psa_project_member where psa_project = '${project}' and person = '${team[0].id}'`);
    expectOk(await other.user.call('DELETE', `/data/psa_project_member/${row.id}`), 'take off the team');
    expect(await mine(other.user)).toBe(4);
    expectOk(await other.user.call('PATCH', `/data/psa_project/${project}`, { status: 'completed' }), 'complete');
    expect(await mine(other.user)).toBe(0);
  });
});
