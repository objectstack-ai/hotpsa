// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp, type User } from '../kit/app';
import { addJob, inPeople, people, putOnJob, staffedProject, type Person } from '../kit/people';

/**
 * The rows of My Week (*Screens* in docs/phases/02/design.md): typed hours become time entries, and whatever changes an entry writes the row again. No
 * job and no flow runs by a schedule here. What several people do at once is in `week-rows-at-once.test.ts`, and the night in `week-rows-night.test.ts`.
 */
type Row = Record<string, any>;
const ENTRIES = '/data/psa_time_entry';
const ROWS = '/data/psa_week_row';
const plus = (day: string, by: number) => new Date(Date.parse(day) + by * 86_400_000).toISOString().slice(0, 10);
const TODAY = new Date().toISOString().slice(0, 10);
const THIS = plus(TODAY, -((new Date(TODAY).getUTCDay() + 6) % 7));
const [LAST, NEXT] = [plus(THIS, -7), plus(THIS, 7)];

let app: RunningApp;
let manager: Person;
let lead: Person;
let finance: Person;
let settings: string;
beforeAll(async () => {
  app = await startApp('objectstack.config.ts', { settings: { OS_AUTOMATION_SCHEDULED_WORK_ENABLED: 'false' } });
  [manager] = await people(app, 1, 'psa_project_manager');
  [lead] = await people(app, 1, 'psa_delivery_lead');
  [finance] = await people(app, 1, 'psa_finance');
  settings = (await app.database.query<Row>('select id from psa_settings'))[0].id;
});
afterAll(() => app?.stop());

const said = ({ status, code, message }: Answer) => [status, code, message];
const idOf = (answer: Answer): string => (answer.data.record ?? answer.data).id;
const member = async () => (await people(app, 1, 'psa_team_member'))[0];
/** The rows of a week as their person finds them, by the name of the project. */
const rowsOf = async ({ user }: Person, week = LAST): Promise<Row[]> =>
  expectOk(await user.call('POST', `${ROWS}/query`, { where: { week_start: week }, orderBy: [{ field: 'name', order: 'asc' }] }), 'rows').data.records;
/** What Save sends: the changed cells of each row, and the version that was loaded. */
const save = ({ user }: { user: User }, changes: [Row, Row][]) =>
  user.call('POST', '/batch', { operations: changes.map(([row, data]) => ({ object: 'psa_week_row', action: 'update', id: row.id, data, expectedVersion: row.updated_at })) });
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const cells = (row: Row) => [...DAYS.map((day) => row[day] ?? ''), Number(row.total)];
const entriesOf = (person: Person, project?: string) =>
  app.database.query<Row>(`select id, psa_timesheet, entry_date::date::text as day, hours::float from psa_time_entry where owner_id = '${person.id}' ${project ? `and psa_project = '${project}'` : ''} order by entry_date, hours`);
const sheetsOf = (person: Person) => app.database.query<Row>(`select id, psa_project, status from psa_timesheet where owner_id = '${person.id}' order by period_start`);
const weeksOf = async (person: Person) => (await app.database.query<Row>(`select week_start::date::text as week from psa_person_week where person = '${person.id}' order by 1`)).map((row) => row.week);
const book = ({ user }: Person, project: string, day: string, hours = 8, more: Row = {}) => user.call('POST', ENTRIES, { psa_project: project, entry_date: day, hours, ...more });
const pending = async (sheet: string) => (await app.database.query<Row>(`select id from sys_approval_request where record_id = '${sheet}' and status = 'pending'`))[0].id;
const submit = (person: Person, sheet: string) => person.user.call('PATCH', `/data/psa_timesheet/${sheet}`, { status: 'submitted' });

describe('what is typed', () => {
  let anna: Person;
  let projects: Row[];
  beforeAll(async () => {
    projects = [];
    for (const name of ['A', 'B', 'C', 'D', 'E']) projects.push(await staffedProject(app, manager, [], name));
  });
  beforeEach(async () => {
    anna = await member();
    for (const { id, job } of projects) await putOnJob(app, manager, id, anna, job);
  });

  test('five rows become entries, on one timesheet for each project, and an emptied day deletes its entry', async () => {
    const rows = await rowsOf(anna);
    expect(rows.map((row) => [row.name, ...cells(row), row.status])).toEqual(['A', 'B', 'C', 'D', 'E'].map((name) => [`${name} · ${name} job`, '', '', '', '', '', '', '', 0, 'draft']));
    expectOk(await save(anna, [
      [rows[0], { monday: '1.5', tuesday: '1,5', wednesday: '1:30' }],
      [rows[1], { monday: '2', sunday: '0.25' }],
      [rows[2], { friday: '8' }],
      [rows[3], { monday: ' 3 ' }],
      [rows[4], { monday: '0:45', friday: ',5' }],
    ]), 'save');
    const after = await rowsOf(anna);
    expect(after.map(cells)).toEqual([
      ['1.5', '1.5', '1.5', '', '', '', '', 4.5],
      ['2', '', '', '', '', '', '0.25', 2.25],
      ['', '', '', '', '8', '', '', 8],
      ['3', '', '', '', '', '', '', 3],
      ['0.75', '', '', '', '0.5', '', '', 1.25],
    ]);
    expect((await entriesOf(anna, projects[0].id)).map((one) => [one.day, one.hours])).toEqual([[LAST, 1.5], [plus(LAST, 1), 1.5], [plus(LAST, 2), 1.5]]);
    expect((await entriesOf(anna, projects[1].id)).map((one) => [one.day, one.hours])).toEqual([[LAST, 2], [plus(LAST, 6), 0.25]]);
    const sheets = await sheetsOf(anna);
    expect(sheets.map((sheet) => sheet.psa_project).sort()).toEqual(projects.map((project) => project.id).sort());
    expect(new Set((await entriesOf(anna)).map((one) => one.psa_timesheet)).size).toBe(5);

    expectOk(await save(anna, [[after[0], { tuesday: '', wednesday: null }], [after[1], { monday: '0' }]]), 'empty some days');
    expect((await rowsOf(anna)).slice(0, 2).map(cells)).toEqual([['1.5', '', '', '', '', '', '', 1.5], ['', '', '', '', '', '', '0.25', 0.25]]);
    expect((await entriesOf(anna, projects[0].id)).map((one) => one.day)).toEqual([LAST]);
  });

  test.each([
    ['99', 400, '"99" on {{day}} are no hours of a day. Write them as 1.5, 1,5 or 1:30, from 0.25 to 24, or leave the day empty.'],
    ['1.234', 400, '"1.234" on {{day}} are no hours of a day. Write them as 1.5, 1,5 or 1:30, from 0.25 to 24, or leave the day empty.'],
    ['eight', 400, '"eight" on {{day}} are no hours of a day. Write them as 1.5, 1,5 or 1:30, from 0.25 to 24, or leave the day empty.'],
    ['0.1', 400, '"0.1" on {{day}} are no hours of a day. Write them as 1.5, 1,5 or 1:30, from 0.25 to 24, or leave the day empty.'],
    ['-2', 400, '"-2" on {{day}} are no hours of a day. Write them as 1.5, 1,5 or 1:30, from 0.25 to 24, or leave the day empty.'],
    ['23', 400, 'You have booked 4 hours on {{day}} already, and with these it would be 27. A day takes at most 24 hours, over all projects.'],
  ])('one refused row (%s) stores none, and says why', async (typed, status, message) => {
    const rows = await rowsOf(anna);
    const answer = await save(anna, [[rows[0], { tuesday: '4' }], [rows[1], { wednesday: '4' }], [rows[2], { tuesday: typed }]]);
    expect([answer.status, answer.message]).toEqual([status, message.replace('{{day}}', plus(LAST, 1))]);
    expect(await entriesOf(anna)).toEqual([]);
    expect(await sheetsOf(anna)).toEqual([]);
    expect((await rowsOf(anna)).map(cells)).toEqual(rows.map(cells));
  });

  test('two windows: what the first one saved on Monday is there after the second one saves Tuesday, or that one is refused', async () => {
    const [row] = await rowsOf(anna);
    expectOk(await save(anna, [[row, { monday: '5' }]]), 'the first window');
    const late = await save(anna, [[row, { tuesday: '3' }]]);
    expect([late.status, late.code]).toEqual([409, 'CONCURRENT_UPDATE']);
    expect((await entriesOf(anna)).map((one) => [one.day, one.hours])).toEqual([[LAST, 5]]);
    // Also where no version is sent: only the changed day is handled.
    expectOk(await anna.user.call('PATCH', `${ROWS}/${row.id}`, { tuesday: '3' }), 'without a version');
    expect(cells((await rowsOf(anna))[0])).toEqual(['5', '3', '', '', '', '', '', 8]);
  });

  test('a row that is submitted takes no hours, and the others do; sent back or rejected it says why, and takes them', async () => {
    const rows = await rowsOf(anna);
    expectOk(await save(anna, [[rows[0], { monday: '5' }], [rows[1], { monday: '1' }]]), 'save');
    const [sheet] = (await sheetsOf(anna)).filter((one) => one.psa_project === projects[0].id);
    expectOk(await submit(anna, sheet.id), 'submit');
    let [a, b] = await rowsOf(anna);
    expect([a.status, b.status]).toEqual(['submitted', 'draft']);
    for (const typed of [{ monday: '6' }, { tuesday: '6' }]) {
      expect(said(await save(anna, [[a, typed], [b, { tuesday: '2' }]]))).toEqual([409, 'RECORD_LOCKED', 'The timesheet of this project and week has been submitted, so its hours cannot change. To correct them, recall it from its approval.']);
    }
    expectOk(await save(anna, [[b, { tuesday: '2' }]]), 'the other row');

    expectOk(await manager.user.call('POST', `/approvals/requests/${await pending(sheet.id)}/reject`, { comment: 'Tuesday is missing' }), 'reject');
    await expect.poll(async () => (await rowsOf(anna))[0].status, { timeout: 20_000 }).toBe('rejected');
    [a] = await rowsOf(anna);
    expect(a.reason).toBe('Tuesday is missing');
    expectOk(await save(anna, [[a, { tuesday: '3' }]]), 'type again');
    expectOk(await anna.user.call('PATCH', `/data/psa_timesheet/${sheet.id}`, { status: 'draft' }), 'to draft');
    expectOk(await submit(anna, sheet.id), 'submit again');
    expectOk(await manager.user.call('POST', `/approvals/requests/${await pending(sheet.id)}/approve`, { comment: 'ok' }), 'approve');
    await expect.poll(async () => (await rowsOf(anna))[0].status, { timeout: 20_000 }).toBe('approved');
    expect((await rowsOf(anna))[0].reason).toBeNull();
    expectOk(await manager.user.action('psa_timesheet', 'send_back', { reason: 'Wrong day' }, sheet.id), 'send back');
    [a] = await rowsOf(anna);
    expect([a.status, a.reason, ...cells(a)]).toEqual(['draft', 'Wrong day', '5', '3', '', '', '', '', '', 8]);
  });

  test.each(['rejected', 'sent back'])('hours that go from one job to another in one save keep a timesheet that was %s, whichever row comes first; without any it goes', async (how) => {
    const [{ id: project }] = projects;
    const second = await addJob(app, manager, project, `The right job, ${how}`);
    await putOnJob(app, manager, project, anna, second);
    const rows = async () => (await rowsOf(anna)).filter((row) => row.psa_project === project);
    const [wrong] = (await rows()).filter((row) => row.psa_project_job !== second);
    expectOk(await save(anna, [[wrong, { monday: '8' }]]), 'type');
    const [{ id: sheet }] = await sheetsOf(anna);
    const decided = async (action: 'approve' | 'reject', comment: string) => {
      expectOk(await submit(anna, sheet), 'submit');
      expectOk(await manager.user.call('POST', `/approvals/requests/${await pending(sheet)}/${action}`, { comment }), action);
    };
    const reason = () => rows().then((all) => all.find((row) => row.id === wrong.id)!.reason);
    if (how === 'rejected') {
      await decided('reject', 'Not on Monday');
      await expect.poll(reason, { timeout: 20_000 }).toBe('Not on Monday');
      expectOk(await anna.user.call('PATCH', `/data/psa_timesheet/${sheet}`, { status: 'draft' }), 'to draft');
      await decided('reject', 'Wrong job');
    } else {
      await decided('approve', 'ok');
      await expect.poll(async () => (await sheetsOf(anna))[0].status, { timeout: 20_000 }).toBe('approved');
      expectOk(await manager.user.action('psa_timesheet', 'send_back', { reason: 'Wrong job' }, sheet), 'send back');
    }
    await expect.poll(reason, { timeout: 20_000 }).toBe('Wrong job');
    const status = how === 'rejected' ? 'rejected' : 'draft';
    for (const emptied of [wrong.id, undefined]) {
      const [from, to] = (await rows()).sort((a, b) => Number(b.total) - Number(a.total));
      const both: [Row, Row][] = [[from, { monday: '' }], [to, { monday: '8' }]];
      expectOk(await save(anna, emptied ? both : both.reverse()), 'to the other job');
      await new Promise((done) => setTimeout(done, 1_000)); // what would delete it comes after the save
      expect(await sheetsOf(anna)).toEqual([{ id: sheet, psa_project: project, status }]);
      const now = (await rows()).find((row) => row.id === to.id)!;
      expect([now.status, now.reason, ...cells(now)]).toEqual([status, 'Wrong job', '8', '', '', '', '', '', '', 8]);
    }
    const [full] = (await rows()).filter((row) => Number(row.total) > 0);
    expectOk(await save(anna, [[full, { monday: '' }]]), 'nothing at all');
    await expect.poll(() => sheetsOf(anna), { timeout: 20_000 }).toEqual([]);
    await expect.poll(async () => (await rows()).map((row) => [row.status, row.reason, Number(row.total)]), { timeout: 20_000 }).toEqual([['draft', null, 0], ['draft', null, 0]]);
  });

  test('the first row of a save takes the turn of every timesheet of the week, so that two saves never stand crosswise', async () => {
    const rows = await rowsOf(anna);
    expectOk(await save(anna, [[rows[0], { monday: '1' }], [rows[1], { monday: '1' }]]), 'type');
    const [row] = await rowsOf(anna);
    const other = (await sheetsOf(anna)).find((one) => one.psa_project === projects[1].id)!;
    let done = false;
    let saving: Promise<Answer> | undefined;
    await app.database.atOnce(async (held) => {
      await held.query(`select id from psa_timesheet where id = '${other.id}' for no key update`);
      saving = save(anna, [[row, { tuesday: '1' }]]).finally(() => (done = true));
      await new Promise((go) => setTimeout(go, 3_000));
      expect(done, 'it waits for the timesheet of another row').toBe(false);
    });
    expectOk(await saving!, 'save');
  });

  test('a row cannot be made, deleted, moved or given other numbers than its days', async () => {
    const [row] = await rowsOf(anna);
    expect((await anna.user.call('POST', ROWS, { psa_person_week: row.psa_person_week, psa_project_job: row.psa_project_job })).status).toBe(405);
    expect((await anna.user.call('DELETE', `${ROWS}/${row.id}`)).status).toBe(405);
    await anna.user.call('PATCH', `${ROWS}/${row.id}`, { total: 99, status: 'approved', psa_project_job: projects[1].job, week_start: THIS, name: 'Mine', monday: '1' });
    const [after] = await rowsOf(anna);
    expect([after.name, after.status, after.psa_project_job, ...cells(after)]).toEqual([row.name, 'draft', row.psa_project_job, '1', '', '', '', '', '', '', 1]);
    await anna.user.call('PATCH', `${ROWS}/${row.id}`, { owner_id: manager.id });
    expect((await app.database.query<Row>(`select owner_id from psa_week_row where id = '${row.id}'`))[0].owner_id).toBe(anna.id);
  });
});

test('an administrator and a manager find no row of somebody else, not among what was deleted either', async () => {
  const ivy = await member();
  const { job } = await staffedProject(app, manager, [ivy], 'Secret');
  const [{ id }] = await app.database.query<Row>(`select id from psa_project_member where person = '${ivy.id}' and psa_project_job = '${job}'`);
  const [row] = await rowsOf(ivy);
  expectOk(await manager.user.call('DELETE', `/data/psa_project_member/${id}`), 'off the job');
  expect(await rowsOf(ivy)).toEqual([]);
  for (const { user } of [{ user: app.owner }, manager, lead, finance]) {
    for (const answer of [await user.call('GET', `${ROWS}/recycle-bin`), await user.call('GET', `${ROWS}/${row.id}`), await user.call('GET', `${ROWS}/export?format=json`)]) {
      expect(JSON.stringify(answer.data ?? null)).not.toContain(row.id);
    }
  }
});

describe('an entry that changes elsewhere', () => {
  test('writes the row again: booked, changed, moved to another day, job or week, and deleted', async () => {
    const ben = await member();
    const project = await staffedProject(app, manager, [ben], 'Elsewhere');
    await putOnJob(app, manager, project.id, ben, await addJob(app, manager, project.id, 'Second'));
    const second = (await rowsOf(ben))[1].psa_project_job;
    const both = async (week = LAST) => (await rowsOf(ben, week)).map(cells);
    const empty = ['', '', '', '', '', '', '', 0];

    const entry = idOf(expectOk(await book(ben, project.id, LAST, 4, { psa_project_job: project.job }), 'book'));
    expect(await both()).toEqual([['4', '', '', '', '', '', '', 4], empty]);
    const change = (values: Row) => ben.user.call('PATCH', `${ENTRIES}/${entry}`, values);
    expectOk(await change({ hours: 2.25 }), 'hours');
    expect(await both()).toEqual([['2.25', '', '', '', '', '', '', 2.25], empty]);
    expectOk(await change({ entry_date: plus(LAST, 3) }), 'day');
    expect(await both()).toEqual([['', '', '', '2.25', '', '', '', 2.25], empty]);
    expectOk(await change({ psa_project_job: second }), 'job');
    expect(await both()).toEqual([empty, ['', '', '', '2.25', '', '', '', 2.25]]);
    expectOk(await change({ entry_date: THIS }), 'week');
    expect(await both()).toEqual([empty, empty]);
    expect(await both(THIS)).toEqual([empty, ['2.25', '', '', '', '', '', '', 2.25]]);
    expectOk(await ben.user.call('DELETE', `${ENTRIES}/${entry}`), 'delete');
    expect(await both(THIS)).toEqual([empty, empty]);
  });

  test('a note, a price, a cost or an amount writes no row, and holds none', async () => {
    const ben = await member();
    const project = await staffedProject(app, manager, [ben], 'Notes');
    const entry = idOf(expectOk(await book(ben, project.id, LAST, 4), 'book'));
    const [row] = await rowsOf(ben);
    // Somebody holds the row for as long as this takes, and the person, whose turn everybody takes who works out rows.
    await app.database.atOnce(async (held) => {
      await held.query(`select id from sys_user where id = '${ben.id}' for no key update`);
      await held.query(`select id from psa_week_row where id = '${row.id}' for update`);
      expectOk(await ben.user.call('PATCH', `${ENTRIES}/${entry}`, { notes: 'Workshop', not_billable: true }), 'note');
    });
    const [{ amount, note }] = await app.database.query<Row>(`select notes as note, bill_amount::float as amount from psa_time_entry where id = '${entry}'`);
    expect([note, amount]).toEqual(['Workshop', 400]);
    const [after] = await rowsOf(ben);
    expect(after.updated_at).toBe(row.updated_at);
    expectOk(await save(ben, [[row, { tuesday: '1' }]]), 'what was loaded before the note is still good');
  });

  test('Correct Rate writes no row, and holds none', async () => {
    const ben = await member();
    const { id, job } = await staffedProject(app, manager, [ben], 'Mistyped');
    const entry = idOf(expectOk(await book(ben, id, LAST, 4), 'book'));
    const before = await rowsOf(ben);
    await app.database.atOnce(async (held) => {
      await held.query(`select id from sys_user where id = '${ben.id}' for no key update`);
      await held.query(`select id from psa_week_row where id = '${before[0].id}' for update`);
      expectOk(await manager.user.call('PATCH', `/data/psa_project_job/${job}`, { bill_rate: 150 }), 'the rate');
      expectOk(await manager.user.action('psa_project_job', 'correct_rate', { rate_before: 100, rate_after: 150, hours: 4, reason: 'Typed wrongly' }, job), 'correct');
    });
    expect((await app.database.query<Row>(`select bill_amount::float as amount from psa_time_entry where id = '${entry}'`))[0].amount).toBe(600);
    expect(await rowsOf(ben)).toEqual(before);
  });

  test('of several changes only the rows that differ are written', async () => {
    const ben = await member();
    const projects = [await staffedProject(app, manager, [ben], 'Here'), await staffedProject(app, manager, [ben], 'There')];
    const before = await rowsOf(ben);
    expectOk(await book(ben, projects[0].id, LAST, 4), 'book');
    const after = await rowsOf(ben);
    expect(after.map((row, i) => row.updated_at === before[i].updated_at)).toEqual([false, true]);
  });
});

describe('one entry for a person, a job and a day', () => {
  let cleo: Person;
  let project: Row;
  beforeEach(async () => {
    cleo = await member();
    project = await staffedProject(app, manager, [cleo], 'Once');
  });
  const TAKEN = (hours: number, day: string) => `You have booked ${hours} hours on ${day} for Once job already. Change those instead: a job takes one time entry a day.`;

  test('a second one is refused with a sentence: new, moved to that day, and twice in one import', async () => {
    expectOk(await book(cleo, project.id, LAST, 4), 'book');
    expect(said(await book(cleo, project.id, LAST, 2))).toEqual([409, 'DUPLICATE_VALUE', TAKEN(4, LAST)]);
    const other = idOf(expectOk(await book(cleo, project.id, plus(LAST, 1), 2), 'another day'));
    expect(said(await cleo.user.call('PATCH', `${ENTRIES}/${other}`, { entry_date: LAST }))).toEqual([409, 'DUPLICATE_VALUE', TAKEN(4, LAST)]);
    const twice = await cleo.user.call('POST', `${ENTRIES}/import`, {
      format: 'json', rows: [1, 2].map((hours) => ({ psa_project: project.id, entry_date: plus(LAST, 3), hours })),
    });
    expect(twice.data.results.map((one: Row) => one.ok)).toEqual([true, false]);
    expect(twice.data.results[1].error).toContain('a job takes one time entry a day');
    expect((await entriesOf(cleo)).map((one) => [one.day, one.hours])).toEqual([[LAST, 4], [plus(LAST, 1), 2], [plus(LAST, 3), 1]]);
    // A day that hours have left is free again.
    expectOk(await cleo.user.call('PATCH', `${ENTRIES}/${other}`, { entry_date: plus(LAST, 2) }), 'move');
    expectOk(await book(cleo, project.id, plus(LAST, 1), 3), 'the day that is free again');
  });

  test('another job on that day is another entry, and so is another person', async () => {
    const dora = await member();
    await putOnJob(app, manager, project.id, dora, project.job);
    const second = await addJob(app, manager, project.id, 'Beside it');
    await putOnJob(app, manager, project.id, cleo, second);
    for (const [who, job] of [[cleo, project.job], [cleo, second], [dora, project.job]] as const) expectOk(await book(who, project.id, LAST, 1, { psa_project_job: job }), 'book');
  });

  test('a deleted one comes back from the recycle bin, and not beside another', async () => {
    // An administrator alone restores, and only on a timesheet that they created.
    const sheet = expectOk(await app.owner.action('psa_timesheet', 'create_timesheet_for', { owner_id: cleo.id, psa_project: project.id, period_start: LAST }), 'sheet');
    const [{ id }] = await sheetsOf(cleo);
    const enter = async (day: string, hours: number) => idOf(expectOk(await app.owner.call('POST', ENTRIES, { psa_timesheet: id, entry_date: day, hours }), `enter ${JSON.stringify(sheet.data)}`));
    await enter(plus(LAST, 1), 1);
    const first = await enter(LAST, 4);
    const remove = async (entry: string) => expectOk(await app.owner.call('DELETE', `${ENTRIES}/${entry}`), 'delete').data.recycleBinEntryId;
    const restore = (bin: string) => app.owner.call('POST', `${ENTRIES}/recycle-bin/${bin}/restore`, {});
    const bin = await remove(first);
    const other = await enter(LAST, 2);
    expect(said(await restore(bin))).toEqual([409, 'RECORD_LOCKED', `There are other hours on ${LAST} for Once job now, and a job takes one time entry a day. So these cannot be restored. Change the others instead.`]);
    await remove(other);
    expectOk(await restore(bin), 'restore');
    expect((await entriesOf(cleo)).map((one) => one.hours)).toEqual([4, 1]);
    expect(cells((await rowsOf(cleo))[0])).toEqual(['4', '1', '', '', '', '', '', 5]);
    expect(said(await app.owner.call('POST', ENTRIES, { psa_timesheet: id, entry_date: LAST, hours: 1 }))).toEqual([409, 'DUPLICATE_VALUE',
      `There are hours of this person on ${LAST} for Once job already. Change those instead: a job takes one time entry a day.`]);
  });
});

test('entries that stood twice before the app was updated stay, and a cell that holds both is not typed in until one is left', async () => {
  const dan = await member();
  const project = await staffedProject(app, manager, [dan], 'Before');
  const first = idOf(expectOk(await book(dan, project.id, LAST, 4), 'book'));
  const [{ columns }] = await app.database.query<Row>(`select string_agg(quote_ident(column_name), ',') as columns from information_schema.columns where table_name = 'psa_time_entry' and column_name not in ('id', 'once_key')`);
  await app.database.atOnce(async (database) => {
    await database.query(`update psa_time_entry set once_key = null where id = '${first}'`);
    await database.query(`insert into psa_time_entry (id, ${columns}) select 'twice-${first}', ${columns} from psa_time_entry where id = '${first}'`);
  });
  expectOk(await dan.user.action('psa_person_week', 'my_week', {}), 'My Week');
  expectOk(await book(dan, project.id, plus(LAST, 1), 1), 'another day');
  const [row] = await rowsOf(dan);
  expect(cells(row)).toEqual(['8', '1', '', '', '', '', '', 9]);
  expect(said(await save(dan, [[row, { monday: '5' }]]))).toEqual([400, 'VALIDATION_FAILED',
    `There are several time entries for this job on ${LAST}, so it is not clear which one to change. Delete all but one of them first.`]);
  for (const id of [first, `twice-${first}`]) {
    expect(said(await dan.user.call('PATCH', `${ENTRIES}/${id}`, { hours: 3 }))).toEqual([409, 'DUPLICATE_VALUE',
      `There are several time entries on ${LAST} for Before job, from before they were kept in one. Delete all but one of them, or move them to other days. Then change the one that is left.`]);
    expectOk(await dan.user.call('PATCH', `${ENTRIES}/${id}`, { hours: 4, notes: 'As it is' }), 'a note');
  }
  expectOk(await dan.user.call('DELETE', `${ENTRIES}/twice-${first}`), 'delete one');
  expectOk(await save(dan, [[(await rowsOf(dan))[0], { monday: '5' }]]), 'type');
  expect(said(await book(dan, project.id, LAST, 2))[1]).toBe('DUPLICATE_VALUE');
  expect(cells((await rowsOf(dan))[0])).toEqual(['5', '1', '', '', '', '', '', 6]);
});

describe('a timesheet without hours', () => {
  test('goes with its last entry, deleted or moved away, and the one whose hours are left stays', async () => {
    const eva = await member();
    const project = await staffedProject(app, manager, [eva], 'Last one');
    const [first, second] = [idOf(expectOk(await book(eva, project.id, LAST, 4), 'book')), idOf(expectOk(await book(eva, project.id, plus(LAST, 1), 4), 'book'))];
    expectOk(await eva.user.call('DELETE', `${ENTRIES}/${first}`), 'delete one');
    expect(await sheetsOf(eva)).toHaveLength(1);
    const [{ id }] = await sheetsOf(eva);
    expectOk(await eva.user.call('PATCH', `${ENTRIES}/${second}`, { entry_date: THIS }), 'move the last one');
    const [left, ...more] = await sheetsOf(eva);
    expect([more.length, left.id === id]).toEqual([0, false]);
    const { data } = expectOk(await eva.user.call('DELETE', `${ENTRIES}/${second}`), 'delete the last one');
    expect(await sheetsOf(eva)).toEqual([]);
    expect(said(await app.owner.call('POST', `${ENTRIES}/recycle-bin/${data.recycleBinEntryId}/restore`, {}))).toEqual([409, 'RESTORE_PARENT_IN_RECYCLE_BIN',
      'This record cannot be restored yet: the record it belongs to is in the recycle bin. Restore that record first.']);
  });

  test('cannot be submitted, and takes its hours along when it is deleted itself', async () => {
    const eva = await member();
    const project = await staffedProject(app, manager, [eva], 'Empty');
    const { id } = await eva.user.create('psa_timesheet', { psa_project: project.id, period_start: LAST });
    const NOTHING = [400, 'VALIDATION_FAILED', 'There are no hours on this timesheet, so there is nothing to approve. Enter them first, or delete the timesheet.'];
    expect(said(await submit(eva, id))).toEqual(NOTHING);
    const at_once = await eva.user.call('POST', '/data/psa_timesheet', { psa_project: project.id, period_start: THIS, status: 'submitted' });
    expect(said(at_once)).toEqual(NOTHING);
    expectOk(await book(eva, project.id, LAST, 4), 'book');
    expectOk(await submit(eva, id), 'submit with hours');
    expectOk(await eva.user.call('POST', `/approvals/requests/${await pending(id)}/recall`, {}), 'recall');
    await expect.poll(async () => (await sheetsOf(eva))[0].status, { timeout: 20_000 }).toBe('draft');
    expectOk(await eva.user.call('DELETE', `/data/psa_timesheet/${id}`), 'delete the timesheet');
    expect([await sheetsOf(eva), await entriesOf(eva)]).toEqual([[], []]);
    expect((await rowsOf(eva)).map(cells)).toEqual([['', '', '', '', '', '', '', 0]]);
  });
});

describe('the weeks that are there', () => {
  test('who leaves a job has no empty row of it in an older week either, also when the project is deleted', async () => {
    for (const leave of ['staffing', 'project'] as const) {
      const fay = await member();
      const { id } = await staffedProject(app, manager, [fay], `Leaves the ${leave}`);
      const job = await addJob(app, manager, id, 'For a while');
      const staffing = await putOnJob(app, manager, id, fay, job);
      const OLD = plus(THIS, -28);
      const entry = idOf(expectOk(await book(fay, id, OLD, 1, { psa_project_job: job }), 'book'));
      expectOk(await fay.user.call('DELETE', `${ENTRIES}/${entry}`), 'delete');
      expect((await rowsOf(fay, OLD)).filter((row) => row.psa_project_job === job).map(cells)).toEqual([['', '', '', '', '', '', '', 0]]);
      expectOk(await (leave === 'project' ? app.owner.call('DELETE', `/data/psa_project/${id}`) : manager.user.call('DELETE', `/data/psa_project_member/${staffing}`)), leave);
      for (const week of [OLD, LAST, THIS, NEXT]) expect((await rowsOf(fay, week)).filter((row) => row.psa_project_job === job || row.psa_project_job === null), `${leave} ${week}`).toEqual([]);
    }
  });

  test('somebody new in People has last week, this one and the next, without rows, and a job brings a row into each', async () => {
    const fay = await member();
    await inPeople(app, fay);
    expect(await weeksOf(fay)).toEqual([LAST, THIS, NEXT]);
    for (const week of [LAST, THIS, NEXT]) expect(await rowsOf(fay, week)).toEqual([]);
    const { id, job } = await staffedProject(app, manager, [fay], 'Joined');
    for (const week of [LAST, THIS, NEXT]) expect((await rowsOf(fay, week)).map((row) => row.name)).toEqual(['Joined · Joined job']);
    expectOk(await book(fay, id, LAST, 4), 'book');
    const [{ id: staffing }] = await app.database.query<Row>(`select id from psa_project_member where person = '${fay.id}' and psa_project_job = '${job}'`);
    expectOk(await manager.user.call('DELETE', `/data/psa_project_member/${staffing}`), 'off the job');
    expect([(await rowsOf(fay, LAST)).map(cells), await rowsOf(fay, THIS)]).toEqual([[['4', '', '', '', '', '', '', 4]], []]);
    const [late] = await rowsOf(fay);
    const answer = await save(fay, [[late, { tuesday: '4' }]]);
    expect([answer.status, (await entriesOf(fay)).length], answer.message).toEqual([403, 1]);
  });

  test('a week made ahead is not asked for, and Nothing to Book works on it', async () => {
    const fay = await member();
    await staffedProject(app, manager, [fay], 'Ahead');
    const { data } = expectOk(await lead.user.call('POST', '/data/psa_person_week/query', { where: { person: fay.id, not_submitted: true } }), 'Not Submitted');
    expect(data.records).toEqual([]);
    const [{ id }] = await app.database.query<Row>(`select id from psa_person_week where person = '${fay.id}' and week_start::date = '${NEXT}'`);
    expectOk(await fay.user.call('PATCH', `/data/psa_person_week/${id}`, { nothing_to_book: true }), 'nothing to book');
    const [week] = await app.database.query<Row>(`select nothing_to_book, not_submitted, checked_at from psa_person_week where id = '${id}'`);
    expect(week).toEqual({ nothing_to_book: true, not_submitted: false, checked_at: null });
  });

  test('saving hours makes the next week of that person, and of nobody else', async () => {
    const [fay, gus] = [await member(), await member()];
    const { id } = await staffedProject(app, manager, [fay, gus], 'Next week');
    for (const { id: person } of [fay, gus]) {
      await app.database.query(`delete from psa_week_row where owner_id = '${person}' and week_start::date = '${NEXT}'`);
      await app.database.query(`delete from psa_person_week where person = '${person}' and week_start::date = '${NEXT}'`);
    }
    expectOk(await book(fay, id, THIS, 1), 'book');
    expect([await weeksOf(fay), await weeksOf(gus)]).toEqual([[LAST, THIS, NEXT], [LAST, THIS]]);
    expect(await rowsOf(fay, NEXT)).toHaveLength(1);
  });

  const close = (day: string) => finance.user.action('psa_settings', 'close_time', { day, waiting: 0 }, settings);
  const openAgain = (from: string, through: string) => finance.user.action('psa_settings', 'open_time_again', { from, through }, settings);

  test('My Week in the menu makes every week since the latest one, also where nothing runs by a schedule, but for weeks that are closed', async () => {
    const fay = await member();
    const { id } = await staffedProject(app, manager, [fay], 'Away');
    const OLD = plus(THIS, -21);
    const back = async () => {
      await app.database.query(`delete from psa_week_row where owner_id = '${fay.id}' and week_start::date > '${OLD}'`);
      await app.database.query(`delete from psa_person_week where person = '${fay.id}' and week_start::date > '${OLD}'`);
      expect(await weeksOf(fay)).toEqual([OLD]);
    };
    expectOk(await book(fay, id, OLD, 1), 'three weeks ago');
    await back();
    // Whoever else is named, it is the week of who asks.
    const { data } = expectOk(await fay.user.action('psa_person_week', 'my_week', { person: manager.id, user: manager.id }), 'My Week');
    const [{ id: now }] = await app.database.query<Row>(`select id from psa_person_week where person = '${fay.id}' and week_start::date = '${THIS}'`);
    expect(data.result ?? data).toEqual({ id: now, week_start: THIS, made: 4 });
    expect(await weeksOf(fay)).toEqual([OLD, plus(THIS, -14), LAST, THIS, NEXT]);
    for (const week of [plus(THIS, -14), LAST]) {
      const [row] = await rowsOf(fay, week);
      expectOk(await save(fay, [[row, { monday: '2' }]]), `fill in ${week}`);
    }
    expect((await entriesOf(fay)).map((one) => [one.day, one.hours])).toEqual([[OLD, 1], [plus(THIS, -14), 2], [LAST, 2]]);

    await back();
    expectOk(await close(plus(THIS, -8)), 'close the week before last');
    try {
      expectOk(await fay.user.action('psa_person_week', 'my_week', {}), 'My Week');
      expect(await weeksOf(fay)).toEqual([OLD, LAST, THIS, NEXT]);

      // Nothing to Book for last week says nothing about the weeks before it.
      await back();
      expectOk(await openAgain(plus(THIS, -14), plus(THIS, -8)), 'open again');
      expectOk(await fay.user.call('POST', '/data/psa_person_week', { person: fay.id, week_start: THIS, nothing_to_book: true }), 'nothing this week');
      expectOk(await fay.user.action('psa_person_week', 'my_week', {}), 'My Week');
      expect(await weeksOf(fay)).toEqual([OLD, plus(THIS, -14), LAST, THIS, NEXT]);
    } finally {
      await close(plus(THIS, -700));
      await openAgain('2020-01-01', plus(THIS, -8));
    }
  });

  test('in a week with closed days the open ones are saved, and a closed one is refused by name; who joins then finds their job in it', async () => {
    const fay = await member();
    const { id, job } = await staffedProject(app, manager, [fay], 'Half closed');
    expectOk(await book(fay, id, LAST, 4), 'book');
    const through = plus(LAST, 2);
    expectOk(await close(through), 'close through Wednesday');
    try {
      const [row] = await rowsOf(fay);
      expectOk(await save(fay, [[row, { thursday: '3' }]]), 'an open day');
      const [again] = await rowsOf(fay);
      // The form of a phone sends the whole row.
      expectOk(await save(fay, [[again, { ...Object.fromEntries(DAYS.map((day) => [day, again[day]])), friday: '2' }]]), 'the whole row');
      const [last] = await rowsOf(fay);
      expect(cells(last)).toEqual(['4', '', '', '3', '2', '', '', 9]);
      expect(said(await save(fay, [[last, { tuesday: '1', saturday: '1' }]]))).toEqual([409, 'RECORD_LOCKED',
        `Time is closed through ${through}, so hours on ${plus(LAST, 1)} can no longer be added, changed, moved or deleted. Enter them on a later day, or ask a project accountant to open that day again.`]);
      const gus = await member();
      await putOnJob(app, manager, id, gus, job);
      expect(await rowsOf(gus, LAST)).toHaveLength(1);
      expectOk(await close(plus(LAST, 6)), 'close the rest');
      const hal = await member();
      await putOnJob(app, manager, id, hal, job);
      expect([await weeksOf(hal), await rowsOf(hal, THIS)]).toEqual([[THIS, NEXT], [expect.anything()]]);
    } finally {
      await openAgain('2020-01-01', plus(LAST, 6));
    }
  });

  test('somebody who is inactive has no weeks to open, and a closed project or job gives no empty row', async () => {
    const fay = await member();
    const { id, job } = await staffedProject(app, manager, [fay], 'Over');
    expectOk(await book(fay, id, LAST, 4), 'book');
    expectOk(await manager.user.call('PATCH', `/data/psa_project_job/${job}`, { active: false }), 'the job ends');
    expectOk(await fay.user.action('psa_person_week', 'my_week', {}), 'My Week');
    expect([await rowsOf(fay, THIS), (await rowsOf(fay, LAST)).map(cells)]).toEqual([[], [['4', '', '', '', '', '', '', 4]]]);
    const gone = await member();
    await inPeople(app, gone, {});
    await app.database.query(`delete from psa_person_week where person = '${gone.id}'`);
    await inPeople(app, gone, { active: false });
    expect(said(await gone.user.action('psa_person_week', 'my_week', {}))).toEqual([403, 'FORBIDDEN', 'You are not active in People, so there are no weeks to fill in. Ask a project director or a project accountant.']);
    expect(await weeksOf(gone)).toEqual([]);
  });
});
