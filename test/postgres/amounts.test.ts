// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp } from '../kit/app';
import { people, staffedProject, type Person } from '../kit/people';

/** What an entry costs and is billed at is its hours times its rates, whatever happened to it, and it is on the project of its timesheet. */
let app: RunningApp;
let manager: Person;
let next: Person; // manages other projects
let finance: Person;
let team: Person[];
let admin: Person;
beforeAll(async () => {
  app = await startApp('objectstack.config.ts');
  [manager, next] = await people(app, 2, 'psa_project_manager');
  [finance] = await people(app, 1, 'psa_finance');
  team = await people(app, 6, 'psa_team_member');
  const [{ id }] = await app.database.query<{ id: string }>(`select id from sys_user where email = '${app.owner.email}'`);
  admin = { user: app.owner, id };
});
afterAll(() => app?.stop());

const record = (answer: Answer, doing: string) => {
  const { data } = expectOk(answer, doing);
  return data.record ?? data;
};
const post = (person: Person, entry: object) => person.user.call('POST', '/data/psa_time_entry', entry);
const book = (person: Person, project: string, day: string, hours: number) => post(person, { psa_project: project, entry_date: day, hours });
const patchEntry = (person: Person, id: string, values: object) => person.user.call('PATCH', `/data/psa_time_entry/${id}`, values);
const patchSheet = (person: Person, id: string, values: object) => person.user.call('PATCH', `/data/psa_timesheet/${id}`, values);

interface Entry { id: string; psa_project: string; psa_timesheet: string; hours: number; notes: string | null; is_billable: boolean; cost_rate: number; cost_amount: number; bill_rate: number; bill_amount: number }
const numbers = <T extends object>(row: T): T =>
  Object.fromEntries(Object.entries(row).map(([key, value]) => [key, /hours|rate|amount|total|cost/.test(key) && value !== null ? Number(value) : value])) as T;
const entriesOf = async (where: string) =>
  (await app.database.query<Entry>(`select id, psa_project, psa_timesheet, hours, notes, is_billable, cost_rate, cost_amount, bill_rate, bill_amount from psa_time_entry where ${where} order by entry_date, id`)).map(numbers);
const sheetOf = async (id: string) =>
  numbers((await app.database.query<Record<string, unknown>>(`select psa_project, name, status, total_hours, total_cost, total_bill_amount from psa_timesheet where id = '${id}'`))[0]);

/** A project on which an hour costs 70 and is billed at 140. Elsewhere it is 50 and 100. */
const dearer = async (name: string, on: Person[], rates: object = { unit: 'hour', cost_rate: 70, bill_rate: 140 }, boss = manager) => {
  const project = await staffedProject(app, boss, on, name);
  const card = await finance.user.create('psa_rate_card', { name: `${name} dearer`, seniority: 'senior', unit: 'hour', ...rates });
  for (const { id } of await app.database.query<{ id: string }>(`select id from psa_project_member where psa_project = '${project.id}'`)) {
    expectOk(await boss.user.call('PATCH', `/data/psa_project_member/${id}`, { rate_card: card.id }), 'another rate card');
  }
  return project;
};

/** Holds the timesheets, so that each call has read what it changes before the first of them is saved. They go on in the order given. */
const queued = async (sheets: string[], calls: (() => Promise<Answer>)[]) => {
  const begun: Promise<Answer>[] = [];
  await app.database.atOnce(async (database) => {
    for (const sheet of [...sheets].sort()) await database.query(`select id from psa_timesheet where id = '${sheet}' for no key update`);
    for (const go of calls) {
      begun.push(go());
      await new Promise((done) => setTimeout(done, 1_000));
    }
  });
  return Promise.all(begun);
};

describe('half a cent goes up', () => {
  // By hand: 40.15 × 1.5 = 60.225; 301.40 ÷ 8 = 37.675.
  test.each([
    ['an hour at 40.15', { unit: 'hour', cost_rate: 40.15, bill_rate: 40.15 }, 1.5, 40.15, 60.23],
    ['a day at 301.40', { unit: 'day', cost_rate: 301.4, bill_rate: 301.4 }, 1, 37.68, 37.68],
  ])('%s', async (name, rates, hours, rate, amount) => {
    const project = await dearer(`Half a cent, ${name}`, team.slice(0, 1), rates);
    const { id } = record(await book(team[0], project.id, '2026-03-04', hours), 'book');
    const seen = record(await finance.user.call('GET', `/data/psa_time_entry/${id}`), 'read');
    expect([seen.cost_rate, seen.cost_amount, seen.bill_rate, seen.bill_amount].map(Number)).toEqual([rate, amount, rate, amount]);
    // The same when the hours come later.
    expectOk(await patchEntry(team[0], id, { hours: 8 }), 'change');
    expectOk(await patchEntry(team[0], id, { hours }), 'change back');
    expect(await entriesOf(`id = '${id}'`)).toMatchObject([{ cost_amount: amount, bill_amount: amount }]);
    expect(await sheetOf(seen.psa_timesheet.id ?? seen.psa_timesheet)).toMatchObject({ total_cost: amount, total_bill_amount: amount });
  });
});

test('a day of eight hours costs eight times its rate', async () => {
  const project = await dearer('A whole day', team.slice(0, 1), { unit: 'day', cost_rate: 301.4, bill_rate: 301.4 });
  const { id } = record(await book(team[0], project.id, '2026-03-04', 8), 'book');
  // 37.68 × 8, in the first save as after every later one.
  expect(await entriesOf(`id = '${id}'`)).toMatchObject([{ cost_rate: 37.68, cost_amount: 301.44, bill_rate: 37.68, bill_amount: 301.44 }]);
});

describe('two changes of one entry in the same moment', () => {
  const changes: [string, object, object, Partial<Entry>][] = [
    ['the hours, then the notes', { hours: 21 }, { notes: 'Later' }, { hours: 21, notes: 'Later' }],
    ['the hours, then Billable', { hours: 21 }, { is_billable: false }, { hours: 21, is_billable: false }],
    ['the hours, then the day', { hours: 21 }, { entry_date: '2026-03-05' }, { hours: 21 }],
    ['the hours, then a day in another week', { hours: 21 }, { entry_date: '2026-03-11' }, { hours: 21 }],
    ['the notes, then the hours', { notes: 'Before' }, { hours: 21 }, { hours: 21, notes: 'Before' }],
    ['the hours, then the hours', { hours: 3 }, { hours: 21 }, { hours: 21 }],
  ];
  test('leave the cost and the amount of the hours that it has', async () => {
    const project = await staffedProject(app, manager, team, 'Two changes');
    const entries = [];
    for (const person of team) entries.push(record(await book(person, project.id, '2026-03-04', 9), 'book'));
    const seen: unknown[] = [];
    for (const [at, [title, first, then]] of changes.entries()) {
      const { id, psa_timesheet } = entries[at];
      const answers = await queued([psa_timesheet], [first, then].map((values) => () => patchEntry(team[at], id, values)));
      expect(answers.map((answer) => answer.status), title).toEqual([200, 200]);
      const [entry] = await entriesOf(`id = '${id}'`);
      const sheet = await sheetOf(entry.psa_timesheet);
      seen.push([title, entry.hours, entry.cost_amount, entry.bill_amount, entry.notes, entry.is_billable, sheet.total_hours, sheet.total_cost, sheet.total_bill_amount]);
    }
    // An hour costs 50 and is billed at 100.
    expect(seen).toEqual(changes.map(([title, , , { notes = null, is_billable = true }]) => [title, 21, 1050, 2100, notes, is_billable, 21, 1050, is_billable ? 2100 : 0]));
  });

  test('also when nobody orders them', async () => {
    const project = await staffedProject(app, manager, team, 'Two changes at will');
    for (let round = 0; round < 5; round++) {
      const day = `2026-03-0${2 + round}`;
      const entries = await Promise.all(team.map(async (person) => record(await book(person, project.id, day, 9), 'book')));
      const answers = await Promise.all(entries.flatMap(({ id }, at) => [{ hours: 2 + at }, { notes: 'Once' }, { is_billable: false }].map((values) => patchEntry(team[at], id, values))));
      expect(answers.map((answer) => answer.status)).toEqual(Array(18).fill(200));
    }
    for (const one of await entriesOf(`psa_project = '${project.id}'`)) expect([one.cost_amount, one.bill_amount], `${one.hours} hours`).toEqual([one.hours * 50, one.hours * 100]);
  });
});

describe('a timesheet that moves to another project', () => {
  const NOT_STAFFED = (name: string) => `Hours can only be booked by people staffed on the project "${name}". Ask its project manager to add you.`;

  test('takes its hours along, with the cost and the price that hold there', async () => {
    const from = await staffedProject(app, manager, team, 'Moved from');
    const to = await dearer('Moved to', team);
    const { psa_timesheet: sheet } = record(await book(team[0], from.id, '2026-03-04', 8), 'book');
    expectOk(await book(team[0], from.id, '2026-03-05', 1.5), 'book');
    const before = await entriesOf(`psa_timesheet = '${sheet}'`);
    expectOk(await patchSheet(team[0], sheet, { psa_project: to.id }), 'move');
    expect(await entriesOf(`psa_timesheet = '${sheet}'`)).toEqual([
      { ...before[0], psa_project: to.id, cost_rate: 70, cost_amount: 560, bill_rate: 140, bill_amount: 1120 },
      { ...before[1], psa_project: to.id, cost_rate: 70, cost_amount: 105, bill_rate: 140, bill_amount: 210 },
    ]);
    expect(await sheetOf(sheet)).toMatchObject({ psa_project: to.id, total_hours: 9.5, total_cost: 665, total_bill_amount: 1330 });
    // Approved, they count toward the project that they are on, and toward no other.
    expectOk(await patchSheet(team[0], sheet, { status: 'submitted' }), 'submit');
    const [request] = await app.database.query<{ id: string }>(`select id from sys_approval_request where status = 'pending' and record_id = '${sheet}'`);
    expectOk(await manager.user.call('POST', `/approvals/requests/${request.id}/approve`, { comment: 'ok' }), 'approve');
    const billed = async (id: string) => Number(record(await finance.user.call('GET', `/data/psa_project/${id}`), 'read').billable_labor_amount ?? 0);
    expect([await billed(from.id), await billed(to.id)]).toEqual([0, 1330]);
    const cost = async (id: string) => Number((await app.database.query<{ actual_labor_cost: unknown }>(`select actual_labor_cost from psa_project_cost where psa_project = '${id}'`))[0].actual_labor_cost ?? 0);
    expect([await cost(from.id), await cost(to.id)]).toEqual([0, 665]);
  });

  test('with hours on it is not submitted in the same save, for the approval would be asked for the amounts of before', async () => {
    const from = await staffedProject(app, manager, team, 'Submitted from');
    const to = await dearer('Submitted to', team);
    const { psa_timesheet: sheet } = record(await book(team[0], from.id, '2026-03-04', 8), 'book');
    const both = { psa_project: to.id, status: 'submitted' };
    const answer = await patchSheet(team[0], sheet, both);
    expect([answer.status, answer.code, answer.message]).toEqual([409, 'RECORD_LOCKED',
      'The hours of this timesheet get other rates on another project. Move the timesheet first, and submit it after that.']);
    expect(await sheetOf(sheet)).toMatchObject({ psa_project: from.id, status: 'draft', total_cost: 400 });
    expectOk(await patchSheet(team[0], sheet, { psa_project: to.id }), 'move');
    expectOk(await patchSheet(team[0], sheet, { status: 'submitted' }), 'submit');
    const [{ payload_json: kept }] = await app.database.query<{ payload_json: string }>(`select payload_json from sys_approval_request where status = 'pending' and record_id = '${sheet}'`);
    const payload = typeof kept === 'string' ? JSON.parse(kept) : kept;
    expect([payload.total_hours, payload.total_cost, payload.total_bill_amount].map(Number)).toEqual([8, 560, 1120]);
    // Without hours nothing has another amount.
    const { id: empty } = record(await team[0].user.call('POST', '/data/psa_timesheet', { psa_project: from.id, period_start: '2026-03-16', period_end: '2026-03-22' }), 'create');
    expectOk(await patchSheet(team[0], empty, both), 'move and submit');
  });

  test('names nobody as its approver until it is submitted there, and is read by who manages that project from then on', async () => {
    const from = await staffedProject(app, manager, team, 'Approver from');
    const to = await dearer('Approver to', team, undefined, next);
    const { psa_timesheet: sheet } = record(await book(team[0], from.id, '2026-03-04', 8), 'book');
    expectOk(await patchSheet(team[0], sheet, { status: 'submitted' }), 'submit');
    const [request] = await app.database.query<{ id: string }>(`select id from sys_approval_request where status = 'pending' and record_id = '${sheet}'`);
    expectOk(await manager.user.call('POST', `/approvals/requests/${request.id}/reject`, { comment: 'Wrong project' }), 'reject');
    expectOk(await patchSheet(team[0], sheet, { psa_project: to.id }), 'move');
    const readers = async () => Promise.all([manager, next].map(async (who) => (await who.user.call('GET', `/data/psa_timesheet/${sheet}`)).status));
    const approver = async () => (await app.database.query(`select approver from psa_timesheet where id = '${sheet}'`))[0];
    expect([await approver(), await readers()]).toEqual([{ approver: null }, [404, 404]]);
    expectOk(await patchSheet(team[0], sheet, { status: 'draft' }), 'open again');
    expectOk(await patchSheet(team[0], sheet, { status: 'submitted' }), 'submit there');
    expect([await approver(), await readers()]).toEqual([{ approver: next.id }, [404, 200]]);
  });

  test('stays where it is while it has hours on a closed day, and so do they', async () => {
    const from = await staffedProject(app, manager, team, 'Closed from');
    const to = await dearer('Closed to', team);
    const sheets: string[] = [];
    // The first week has a closed day, the second has none.
    for (const day of ['2021-03-03', '2021-03-10']) sheets.push(record(await book(team[0], from.id, day, 8), 'book').psa_timesheet);
    const [{ id: settings }] = await app.database.query<{ id: string }>('select id from psa_settings');
    expectOk(await finance.user.action('psa_settings', 'close_time', { day: '2021-03-03', waiting: 0 }, settings), 'close');
    const answer = await patchSheet(team[0], sheets[0], { psa_project: to.id });
    expect([answer.status, answer.code, answer.message]).toEqual([409, 'RECORD_LOCKED', expect.stringMatching(/^Time is closed through 2021-03-03/)]);
    expect(await entriesOf(`psa_timesheet = '${sheets[0]}'`)).toMatchObject([{ psa_project: from.id, cost_amount: 400 }]);
    expectOk(await patchSheet(team[0], sheets[1], { psa_project: to.id }), 'move the open week');
    expect(await entriesOf(`psa_timesheet = '${sheets[1]}'`)).toMatchObject([{ psa_project: to.id, cost_amount: 560 }]);
  });

  test('is refused where its person is not staffed, and nothing of it has moved', async () => {
    const from = await staffedProject(app, manager, team, 'Stays here');
    const to = await dearer('Without them', team.slice(1));
    const { psa_timesheet: sheet } = record(await book(team[0], from.id, '2026-03-04', 8), 'book');
    const state = async () => [await sheetOf(sheet), await entriesOf(`psa_timesheet = '${sheet}'`)];
    const before = await state();
    const answer = await patchSheet(team[0], sheet, { psa_project: to.id });
    expect(answer.ok).toBe(false);
    // Who is not on a project does not see it either, so the person is refused before the hours are looked at.
    expect(await state()).toEqual(before);
    // An administrator sees it, and is told whom to ask.
    const own = record(await admin.user.call('POST', '/data/psa_timesheet', { psa_project: from.id, owner_id: team[0].id, period_start: '2026-03-16', period_end: '2026-03-22' }), 'create').id as string;
    expectOk(await post(admin, { psa_timesheet: own, psa_project: from.id, entry_date: '2026-03-17', hours: 4 }), 'add');
    const refused = await patchSheet(admin, own, { psa_project: to.id });
    expect([refused.status, refused.code, refused.message]).toEqual([403, 'FORBIDDEN', NOT_STAFFED('Without them')]);
    expect(await sheetOf(own)).toMatchObject({ psa_project: from.id, total_cost: 200 });
    expect(await entriesOf(`psa_timesheet = '${own}'`)).toMatchObject([{ psa_project: from.id, cost_rate: 50, cost_amount: 200 }]);
  });

  test('is refused when its new period leaves hours out', async () => {
    const from = await staffedProject(app, manager, team, 'Period from');
    const to = await dearer('Period to', team);
    const { psa_timesheet: sheet } = record(await book(team[0], from.id, '2026-03-04', 8), 'book');
    const answer = await patchSheet(team[0], sheet, { psa_project: to.id, period_end: '2026-03-03' });
    expect([answer.status, answer.code, answer.message]).toEqual([400, 'VALIDATION_FAILED', 'The date 2026-03-04 is outside this timesheet\'s period (2026-03-02 – 2026-03-03).']);
    expect(await entriesOf(`psa_timesheet = '${sheet}'`)).toMatchObject([{ psa_project: from.id, cost_amount: 400 }]);
  });

  test('takes a month of hours along', async () => {
    const from = await staffedProject(app, manager, team, 'A month from');
    const to = await dearer('A month to', team);
    const { id: sheet } = record(await team[0].user.call('POST', '/data/psa_timesheet', { psa_project: from.id, period_start: '2026-03-01', period_end: '2026-03-31' }), 'create');
    const rows = Array.from({ length: 93 }, (_, at) => ({ psa_timesheet: sheet, psa_project: from.id, entry_date: `2026-03-${String(1 + (at % 31)).padStart(2, '0')}`, hours: 1 }));
    expect(expectOk(await team[0].user.call('POST', '/data/psa_time_entry/import', { format: 'json', rows }), 'import').data).toMatchObject({ ok: 93, errors: 0 });
    expectOk(await patchSheet(team[0], sheet, { psa_project: to.id }), 'move');
    const entries = await entriesOf(`psa_timesheet = '${sheet}'`);
    expect(entries.filter((one) => one.psa_project === to.id && one.cost_amount === 70 && one.bill_amount === 140)).toHaveLength(93);
    expect(await sheetOf(sheet)).toMatchObject({ total_hours: 93, total_cost: 6510 });
  });

  test('and hours that are added, changed, moved and deleted in the same moment end up on one project, at its rates', async () => {
    const one = await staffedProject(app, manager, team, 'At once one');
    const two = await dearer('At once two', team);
    const rates: Record<string, [number, number]> = { [one.id]: [50, 100], [two.id]: [70, 140] };
    let moved = 0;
    for (let round = 0; round < 4; round++) {
      const [from, to] = round % 2 === 0 ? [one.id, two.id] : [two.id, one.id];
      const day = (weekday: number) => new Date(Date.UTC(2026, 2, 2 + 7 * 2 * round + weekday)).toISOString().slice(0, 10);
      const answers = (await Promise.all(team.map(async (person) => {
        const entries: Record<string, any>[] = [];
        for (const at of [0, 1, 2]) entries.push(record(await book(person, from, day(at), 3), 'book'));
        const sheet = entries[0].psa_timesheet as string;
        const calls = [
          () => patchEntry(person, entries[0].id, { hours: 5 }),
          () => patchSheet(person, sheet, { psa_project: to }).then((answer) => ((moved += Number(answer.ok)), answer)),
          () => patchEntry(person, entries[0].id, { notes: 'At once' }),
          () => book(person, from, day(3), 2),
          () => post(person, { psa_timesheet: sheet, entry_date: day(4), hours: 1 }),
          () => patchEntry(person, entries[1].id, { entry_date: day(8) }),
          () => person.user.call('DELETE', `/data/psa_time_entry/${entries[2].id}`),
        ];
        return Promise.all(calls.map((go) => go()));
      }))).flat();
      expect(answers.filter((answer) => !answer.ok && answer.code !== 'CONCURRENT_UPDATE').map((answer) => `${answer.status} ${answer.code} ${answer.message}`)).toEqual([]);
    }
    expect(moved).toBeGreaterThan(0);
    const apart = await app.database.query(`select e.id from psa_time_entry e join psa_timesheet t on t.id = e.psa_timesheet where e.psa_project is distinct from t.psa_project`);
    expect(apart).toEqual([]);
    for (const entry of await entriesOf(`psa_project in ('${one.id}', '${two.id}')`)) {
      const [cost, bill] = rates[entry.psa_project];
      expect([entry.cost_rate, entry.cost_amount, entry.bill_rate, entry.bill_amount]).toEqual([cost, cost * entry.hours, bill, bill * entry.hours]);
    }
    const totals = await app.database.query(
      `select t.id from psa_timesheet t where coalesce(t.total_cost, 0) <> (select coalesce(sum(cost_amount), 0) from psa_time_entry where psa_timesheet = t.id)`,
    );
    expect(totals).toEqual([]);
  });

  test('asks an entry that waited to go to another week to be loaded again', async () => {
    const from = await staffedProject(app, manager, team, 'Another week from');
    const to = await dearer('Another week to', team);
    for (const [person, there] of [[team[0], false], [team[1], true]] as const) {
      const entry = record(await book(person, from.id, '2026-03-04', 9), 'book');
      if (there) expectOk(await book(person, from.id, '2026-03-12', 1), 'start the other week');
      const sheet = entry.psa_timesheet as string;
      const answers = await queued([sheet], [() => patchSheet(person, sheet, { psa_project: to.id }), () => patchEntry(person, entry.id, { entry_date: '2026-03-11' })]);
      expect(answers.map((answer) => [answer.status, answer.code, answer.message]), there ? 'a week that is there' : 'a new week').toEqual([[200, undefined, undefined], [409, 'CONCURRENT_UPDATE',
        'This time entry has just been changed somewhere else. Load it again, and repeat your change if it is still needed.']]);
      expect(await entriesOf(`id = '${entry.id}'`)).toMatchObject([{ psa_project: to.id, psa_timesheet: sheet, cost_rate: 70, cost_amount: 630 }]);
    }
  });

  test('takes along hours that were booked while it waited, and hours that wait for it are at its new rates', async () => {
    const from = await staffedProject(app, manager, team, 'Waits from');
    const to = await dearer('Waits to', team);
    const entry = record(await book(team[0], from.id, '2026-03-04', 9), 'book');
    const sheet = entry.psa_timesheet as string;
    const answers = await queued([sheet], [
      () => post(team[0], { psa_timesheet: sheet, entry_date: '2026-03-05', hours: 1 }),
      () => patchSheet(team[0], sheet, { psa_project: to.id }),
      () => patchEntry(team[0], entry.id, { hours: 2 }),
      () => post(team[0], { psa_timesheet: sheet, entry_date: '2026-03-06', hours: 3 }),
    ]);
    expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200, 200].map((status, at) => (at === 1 || at === 2 ? status : 201)));
    expect((await entriesOf(`psa_timesheet = '${sheet}'`)).map((one) => [one.psa_project, one.hours, one.cost_rate, one.cost_amount, one.bill_amount])).toEqual([
      [to.id, 2, 70, 140, 280], [to.id, 1, 70, 70, 140], [to.id, 3, 70, 210, 420],
    ]);
  });
});
