// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { afterAll, beforeAll, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp } from '../kit/app';
import { addJob, people, putOnJob, rateCard, staffedProject, type Person } from '../kit/people';
import { daysOfEachTest } from '../kit/days';

/**
 * *Correct Rate* (rule 3 and example 29 of docs/phases/02/design.md): a price that was typed wrongly is put right on the job and on its hours that are
 * not submitted. Every number is worked out by hand.
 */
type Row = Record<string, any>;
let app: RunningApp;
let manager: Person;
let outsider: Person; // manages another project, and is on the team of this one where a test says so
let lead: Person;
let finance: Person;
let team: Person[];
beforeAll(async () => {
  app = await startApp('objectstack.config.ts');
  [manager, outsider] = await people(app, 2, 'psa_project_manager');
  [lead] = await people(app, 1, 'psa_delivery_lead');
  [finance] = await people(app, 1, 'psa_finance');
  team = await people(app, 12, 'psa_team_member');
});
afterAll(() => app?.stop());
const dated = daysOfEachTest();

const recordOf = (answer: Answer) => (answer.data.record ?? answer.data) as Row;
const patch = (person: Person, object: string, id: string, values: Row) => person.user.call('PATCH', `/data/${object}/${id}`, values);
const book = async (person: Person, project: string, day: string, hours: number, more: Row = {}) => {
  const { id } = recordOf(expectOk(await person.user.call('POST', '/data/psa_time_entry', { psa_project: project, entry_date: day, hours, ...more }), 'book'));
  const [{ sheet }] = await app.database.query<Row>(`select psa_timesheet as sheet from psa_time_entry where id = '${id}'`);
  return { id: id as string, sheet: sheet as string };
};
const submit = (person: Person, sheet: string) => patch(person, 'psa_timesheet', sheet, { status: 'submitted' });
const decide = async (sheet: string, action: 'approve' | 'reject') => {
  const [{ id }] = await app.database.query<Row>(`select id from sys_approval_request where status = 'pending' and record_id = '${sheet}'`);
  expectOk(await manager.user.call('POST', `/approvals/requests/${id}/${action}`, { comment: 'ok' }), action);
};
const SLIP = { rate_before: 15, rate_after: 150, reason: '15.00 was typed for 150.00' };
const correct = (person: Person, job: string, values: Row = {}) => person.user.action('psa_project_job', 'correct_rate', { ...SLIP, ...values }, job);
const corrected = async (job: string, hours: number, values: Row = {}) => expectOk(await correct(manager, job, { hours, ...values }), 'correct the rate');
/** A project whose one job was added at 15.00 instead of 150.00. */
const mistyped = async (name: string, on: Person[]) => {
  const { id: project, job } = await staffedProject(app, manager, on, name);
  expectOk(await patch(manager, 'psa_project_job', job, { bill_rate: 15 }), 'type it wrongly');
  return { project, job };
};
/** Price, hours and amount of an entry, as they are stored. */
const entry = async (id: string) =>
  Object.values((await app.database.query<Row>(`select bill_rate::float, hours::float, bill_amount::float from psa_time_entry where id = '${id}'`))[0]);
const jobOf = async (job: string) => {
  const { bill_rate, approved_amount, submitted_amount, not_submitted_hours } = recordOf(expectOk(await manager.user.call('GET', `/data/psa_project_job/${job}`), 'read the job'));
  return [bill_rate, approved_amount, submitted_amount, not_submitted_hours].map(Number);
};
const changesOf = async (job: string, person = manager) =>
  expectOk(await person.user.call('POST', '/data/psa_rate_change/query', { where: { psa_project_job: job }, orderBy: [{ field: 'created_at', order: 'asc' }] }), 'what was put right').data.records as Row[];

test('example 29', async () => {
  const [ana, ben, cleo, dora] = team;
  const { project, job } = await mistyped('Example 29', [ana, ben, cleo, dora]);
  const approved = await book(ana, project, dated('2026-03-03'), 10);
  const submitted = await book(ben, project, dated('2026-03-03'), 10);
  const draft = await book(cleo, project, dated('2026-03-03'), 10);
  for (const [person, { sheet }] of [[ana, approved], [ben, submitted]] as const) expectOk(await submit(person, sheet), 'submit');
  await decide(approved.sheet, 'approve');
  const prices = () => Promise.all([approved, submitted, draft].map(({ id }) => entry(id)));
  expect(await jobOf(job)).toEqual([15, 150, 150, 10]);

  await corrected(job, 10);
  expect(await prices()).toEqual([[15, 10, 150], [15, 10, 150], [150, 10, 1500]]);
  expect(await jobOf(job)).toEqual([150, 150, 150, 10]);

  await decide(submitted.sheet, 'reject');
  await corrected(job, 10);
  expect(await prices()).toEqual([[15, 10, 150], [150, 10, 1500], [150, 10, 1500]]);

  const later = await book(dora, project, dated('2026-03-03'), 5);
  expectOk(await patch(manager, 'psa_project_job', job, { bill_rate: 160 }), 'raise the rate');
  expect(await entry(later.id)).toEqual([150, 5, 750]);
  expect(await prices()).toEqual([[15, 10, 150], [150, 10, 1500], [150, 10, 1500]]);

  // The amounts of the job follow once the hours are submitted.
  for (const [person, { sheet }] of [[cleo, draft], [dora, later]] as const) expectOk(await submit(person, sheet), 'submit');
  expect(await jobOf(job)).toEqual([160, 150, 2250, 10]);

  expectOk(await manager.user.action('psa_timesheet', 'send_back', { reason: 'Its price is wrong' }, approved.sheet), 'send back');
  await corrected(job, 10);
  expect((await prices())[0]).toEqual([150, 10, 1500]);
  expect((await jobOf(job))[0], 'the job had another price by then').toBe(160);

  expect((await changesOf(job)).map(({ rate_before, rate_after, entries, hours, reason, changed_by }) => [rate_before, rate_after, entries, hours, reason, changed_by].map(String)))
    .toEqual(Array(3).fill(['15', '150', '1', '10', SLIP.reason, manager.id]));
});

test('it says how many hours of which days first, and days before a chosen one can be left out', async () => {
  const [ana, ben] = team;
  const { project, job } = await mistyped('Told first', [ana, ben]);
  const days = ['2026-03-03', '2026-03-04', '2026-03-10', '2026-03-11'].map((day) => dated(day));
  const entries = [await book(ana, project, days[0], 2), await book(ben, project, days[1], 7.5), await book(ana, project, days[2], 1.25), await book(ana, project, days[3], 3)];
  const other = await addJob(app, manager, project, 'Another job', { bill_rate: 15 });
  await putOnJob(app, manager, project, ana, other);
  const elsewhere = await book(ana, project, days[0], 4, { psa_project_job: other });
  // One hour took another price, since the job had that one when it was booked.
  expectOk(await patch(manager, 'psa_project_job', job, { bill_rate: 20 }), 'another price');
  const at20 = await book(ben, project, days[0], 6);
  expectOk(await patch(manager, 'psa_project_job', job, { bill_rate: 15 }), 'the wrong one again');
  const before = async () => Promise.all([...entries, elsewhere, at20].map(async ({ id }) => (await entry(id))[0]));

  const asked = async (values: Row) => {
    const { status, code, message } = await correct(manager, job, values);
    expect([status, code]).toEqual([409, 'HOURS_TO_CONFIRM']);
    return message;
  };
  const all = `${days[0]} (2), ${days[1]} (7.5), ${days[2]} (1.25), ${days[3]} (3)`;
  expect(await asked({})).toBe(`Nothing is changed yet. 13.75 hours will take the right price: ${all}. Enter 13.75 under Hours to Change to go on.`);
  expect(await asked({ hours: 13 })).toBe(`Nothing is changed. It is 13.75 hours that will take the right price: ${all}. Enter 13.75 under Hours to Change to go on.`);
  expect(await asked({ from_day: days[1] })).toContain(`11.75 hours will take the right price: ${days[1]} (7.5), ${days[2]} (1.25), ${days[3]} (3).`);
  expect(await before()).toEqual([15, 15, 15, 15, 15, 20]);
  expect([(await jobOf(job))[0], await changesOf(job)]).toEqual([15, []]);

  expect(await corrected(job, 11.75, { from_day: days[1] })).toMatchObject({ data: { outcome: 'done', entries: 3, hours: 11.75, left: 0 } });
  expect(await before()).toEqual([15, 150, 150, 150, 15, 20]);
  expect([await entry(entries[2].id), await entry(entries[3].id)], 'two on one timesheet').toEqual([[150, 1.25, 187.5], [150, 3, 450]]);
  expect((await changesOf(job)).map(({ from_day, entries, hours }) => [String(from_day).slice(0, 10), Number(entries), Number(hours)])).toEqual([[days[1], 3, 11.75]]);
});

test('only the manager of the project and a project director run it, with a reason, and no refusal names a price', async () => {
  const [ana, ben] = team;
  const { project, job } = await mistyped('Who may', [ana, ben]);
  await putOnJob(app, manager, project, outsider, job); // on the team, so they read the project and its prices
  const own = await staffedProject(app, outsider, [], 'Managed by the other one');
  const { id } = await book(ana, project, dated('2026-03-03'), 8);
  const told: string[] = [];
  const unchanged = async (what: string) => expect([await entry(id), (await jobOf(job))[0], await changesOf(job)], what).toEqual([[15, 8, 120], 15, []]);

  for (const [who, person] of [['a team member', ana], ['the manager of another project', outsider], ['a project accountant', finance], ['an administrator', { user: app.owner, id: '' }]] as const) {
    for (const values of [{}, { hours: 8 }]) {
      const answer = await correct(person, job, values);
      expect(answer.ok, who).toBe(false);
      expect([403, 404], `${who}: ${answer.status}`).toContain(answer.status);
      told.push(String(answer.message));
    }
    await unchanged(who);
  }
  const [stranger] = await people(app, 1, 'psa_project_manager');
  expect((await correct(stranger, job, { hours: 8 })).status).toBe(404);

  for (const [values, message] of [
    [{ reason: '  ' }, /why the price is changed|"reason" is required/],
    [{ reason: 'x'.repeat(1001) }, /longer than 1,000/],
    [{ rate_after: 15 }, /are the same/],
    [{ rate_after: 12.345 }, /two decimals/],
    [{ rate_after: -1 }, /below zero|at least|minimum|0/],
    [{ rate_before: 17 }, /carry this wrong price/],
    [{ from_day: 'soon' }, /date/i],
    [{ from_day: '2026-02-31' }, /Leave Out Hours Before as a date/],
    [{ from_day: '0000-01-01' }, /Leave Out Hours Before as a date/],
  ] as [Row, RegExp][]) {
    const answer = await correct(manager, job, { hours: 8, ...values });
    expect([answer.status, answer.message], JSON.stringify(values)).toEqual([400, expect.stringMatching(message)]);
    told.push(String(answer.message));
  }
  for (const left of ['rate_before', 'rate_after', 'reason']) expect((await correct(manager, job, { hours: 8, [left]: undefined })).status, left).toBe(400);
  await unchanged('what does not fit');
  told.push(String((await correct(manager, job)).message));
  for (const message of told) expect(message).not.toMatch(/\b15\b|\b150\b|\b17\b|12\.345/);

  // Who manages it still, and lost the position with its prices, is refused as well.
  await app.database.query(`update psa_project set project_manager = '${ben.id}' where id = '${project}'`);
  expect((await correct(ben, job, { hours: 8 })).status).toBe(404);
  await unchanged('without the position');
  await app.database.query(`update psa_project set project_manager = '${manager.id}' where id = '${project}'`);

  expectOk(await correct(lead, job, { hours: 8 }), 'a project director');
  expect(await entry(id)).toEqual([150, 8, 1200]);
  expect((await changesOf(job)).map(({ changed_by }) => changed_by)).toEqual([lead.id]);
  expect(own.job).not.toBe(job);
});

test('what was done is read by who reaches the project and sees prices, and nobody writes it', async () => {
  const [ana] = team;
  const { project, job } = await mistyped('Read by', [ana]);
  const { id } = await book(ana, project, dated('2026-03-03'), 8);
  await corrected(job, 8);
  const [change] = await changesOf(job);
  await putOnJob(app, manager, project, outsider, job);
  for (const person of [outsider, lead, finance]) expect((await changesOf(job, person))[0]).toMatchObject({ rate_before: 15, rate_after: 150, reason: SLIP.reason });
  const [stranger] = await people(app, 1, 'psa_project_manager');
  expect(await changesOf(job, stranger)).toEqual([]);
  expect((await ana.user.call('GET', `/data/psa_rate_change/${change.id}`)).status).toBe(403);
  const admin = recordOf(expectOk(await app.owner.call('GET', `/data/psa_rate_change/${change.id}`), 'an administrator'));
  for (const field of ['rate_before', 'rate_after', 'reason']) expect(admin).not.toHaveProperty(field);

  for (const user of [manager.user, lead.user, finance.user, app.owner]) {
    const row = { psa_project: project, psa_project_job: job, rate_before: 1, rate_after: 2, hours: 99, reason: 'Made up' };
    for (const [method, path, body] of [
      ['POST', 'psa_rate_change', row], ['PATCH', `psa_rate_change/${change.id}`, { hours: 99 }], ['DELETE', `psa_rate_change/${change.id}`],
      ['POST', 'psa_rate_change/import', { format: 'json', rows: [row] }], ['POST', 'psa_rate_change/batch', { operation: 'create', records: [{ data: row }] }],
    ] as [string, string, Row?][]) expect((await user.call(method, `/data/${path}`, body)).ok, `${method} ${path}`).toBe(false);
  }
  expect((await app.database.query<Row>(`select hours::float from psa_rate_change where psa_project = '${project}'`))).toEqual([{ hours: 8 }]);

  // The person sees neither price on the entry, nor in its history, nor that a price changed.
  const mine = recordOf(expectOk(await ana.user.call('GET', `/data/psa_time_entry/${id}`), 'their hours'));
  for (const field of ['bill_rate', 'bill_amount']) expect(mine).not.toHaveProperty(field);
  const history = expectOk(await ana.user.call('POST', '/data/sys_activity/query', { where: { record_id: { $in: [id, job, change.id] } } }), 'history').data.records;
  expect(JSON.stringify(history)).not.toMatch(/bill_rate|bill_amount|Bill Rate|\b150\b/);
});

test('on a closed day a draft and rejected hours take the right price, and nothing else of them changes', async () => {
  const [ana, ben, cleo] = team;
  const { project, job } = await mistyped('On a closed day', [ana, ben, cleo]);
  const day = dated('2026-03-03');
  const draft = await book(ana, project, day, 4, { notes: 'On site' });
  const rejected = await book(ben, project, day, 6);
  const waiting = await book(cleo, project, day, 7);
  for (const [person, { sheet }] of [[ben, rejected], [cleo, waiting]] as const) expectOk(await submit(person, sheet), 'submit');
  await decide(rejected.sheet, 'reject');
  const [{ id: settings }] = await app.database.query<Row>('select id from psa_settings');
  const closed = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
  expectOk(await finance.user.action('psa_settings', 'close_time', { day: closed, waiting: 0 }, settings), 'close time');
  try {
    const rest = async () => (await app.database.query<Row>(
      `select e.id, entry_date::text, hours::float, notes, not_billable, e.psa_timesheet, psa_project_job, e.owner_id, cost_rate::float, cost_amount::float, cost_source, timesheet_status
         from psa_time_entry e where e.psa_project = '${project}' order by e.id`));
    const before = await rest();
    await corrected(job, 10);
    expect([await entry(draft.id), await entry(rejected.id), await entry(waiting.id)]).toEqual([[150, 4, 600], [150, 6, 900], [15, 7, 105]]);
    expect(await rest()).toEqual(before);

    // Rejected on the closed day, the third one can be put right too.
    await decide(waiting.sheet, 'reject');
    await corrected(job, 7);
    expect(await entry(waiting.id)).toEqual([150, 7, 1050]);

    for (const values of [{ hours: 5 }, { notes: 'Another' }, { not_billable: true }, { entry_date: dated('2026-03-04') }]) {
      const answer = await patch(ana, 'psa_time_entry', draft.id, values);
      expect([answer.status, answer.code], JSON.stringify(values)).toEqual([409, 'RECORD_LOCKED']);
    }
    for (const person of [ana, manager, lead, finance]) {
      for (const values of [{ bill_rate: 1 }, { bill_rate: 1, timesheet_status: 'draft' }]) await patch(person, 'psa_time_entry', draft.id, values); // refused, or dropped
    }
    expect(await entry(draft.id)).toEqual([150, 4, 600]);
    expect((await ana.user.call('DELETE', `/data/psa_time_entry/${draft.id}`)).ok).toBe(false);
  } finally {
    expectOk(await finance.user.action('psa_settings', 'open_time_again', { from: '2000-01-01', through: closed }, settings), 'open time again');
  }
});

test('twelve people submit, book and change hours while it runs: each hour has one of the two prices, and the sums are right', async () => {
  const { project, job } = await mistyped('At the same moment', team);
  const weeks = await Promise.all(team.map((person) => book(person, project, dated('2026-03-03'), 3)));
  const second = await Promise.all(team.map((person) => book(person, project, dated('2026-03-04'), 2)));
  const running = correct(manager, job, { hours: 60 });
  // It has told the number and changed the job. Now the others come, while it goes through the timesheets.
  await expect.poll(async () => (await app.database.query<Row>(`select bill_rate::float as rate from psa_project_job where id = '${job}'`))[0].rate, { interval: 5 }).toBe(150);
  const others = await Promise.all([
    ...team.slice(6).map((person, at) => submit(person, weeks[6 + at].sheet)),
    ...team.slice(0, 6).map((person) => person.user.call('POST', '/data/psa_time_entry', { psa_project: project, entry_date: dated('2026-03-05'), hours: 1 })),
    ...team.slice(0, 3).map((person, at) => patch(person, 'psa_time_entry', second[at].id, { hours: 2.5 })),
  ]);
  for (const answer of others) expectOk(answer, 'beside it');
  const { data } = expectOk(await running, 'correct the rate');

  const rows = await app.database.query<Row>(
    `select id, bill_rate::float as rate, hours::float, bill_amount::float as amount, timesheet_status as state, psa_timesheet as sheet from psa_time_entry where psa_project_job = '${job}'`);
  expect(rows).toHaveLength(30);
  for (const { rate, hours, amount } of rows) expect([[15, 150].includes(rate), amount]).toEqual([true, hours * rate]);
  expect(rows.filter(({ rate, state }) => rate === 15 && state === 'draft'), 'left behind').toEqual([]);
  const submitted = rows.filter(({ state }) => state === 'submitted');
  expect(submitted).toHaveLength(12);
  const sum = (of: Row[]) => of.reduce((total, { amount }) => total + amount, 0);
  expect((await jobOf(job))[2], 'the sum of the job').toBe(sum(submitted));
  for (const { sheet, total } of await app.database.query<Row>(`select id as sheet, total_bill_amount::float as total from psa_timesheet where psa_project = '${project}'`)) {
    expect(total, 'the sum of a timesheet').toBe(sum(rows.filter((row) => row.sheet === sheet)));
  }
  // What it says it did is what it did. What was booked at the right price meanwhile is not in it.
  const old = new Set([...weeks, ...second].map(({ id }) => id));
  const [done] = await changesOf(job);
  expect([Number(done.entries), Number(done.hours)]).toEqual([data.entries, data.hours]);
  expect(Number(done.entries)).toBe(rows.filter(({ id, rate }) => old.has(id) && rate === 150).length);
});

test('hours that are on their way at the wrong price when the job takes the right one are not left behind', async () => {
  const [ana] = team;
  const { project, job } = await mistyped('On their way', [ana]);
  // She has a timesheet, with no hour at the wrong price on it. So nothing but the import itself leads there.
  expectOk(await patch(manager, 'psa_project_job', job, { bill_rate: 20 }), 'another price');
  const { sheet } = await book(ana, project, dated('2026-03-03'), 1);
  expectOk(await patch(manager, 'psa_project_job', job, { bill_rate: 15 }), 'type it wrongly');
  const rows = ['2026-03-04', '2026-03-05', '2026-03-06', '2026-03-07', '2026-03-08'].map((day) => ({ psa_project: project, entry_date: dated(day), hours: 0.25 }));
  const importing = ana.user.call('POST', '/data/psa_time_entry/import', { format: 'json', rows });
  // It holds the timesheet, and nobody sees its hours yet.
  await expect.poll(() => app.database.query<Row>(`select id from psa_timesheet where id = '${sheet}' for update skip locked`), { interval: 5, timeout: 10_000 }).toEqual([]);
  const { data } = await corrected(job, 0);
  expect(expectOk(await importing, 'import').data).toMatchObject({ ok: 5 });
  expect(data.entries, 'the import was on its way').toBeGreaterThan(0); // its later rows read the right price
  expect(await app.database.query<Row>(`select bill_rate::float as rate, sum(bill_amount)::float as amount from psa_time_entry where psa_project_job = '${job}' group by 1 order by 1`))
    .toEqual([{ rate: 20, amount: 20 }, { rate: 150, amount: 187.5 }]);
});

test('the first hours of somebody in a week, on their way at that moment, are counted and changed too', async () => {
  const [ana] = team;
  const { project, job } = await mistyped('A new week', [ana]);
  const rows = Array.from({ length: 7 }, (_, at) => ({ psa_project: project, entry_date: dated(`2026-03-0${2 + at}`), hours: 0.25 }));
  const importing = ana.user.call('POST', '/data/psa_time_entry/import', { format: 'json', rows });
  // There is no timesheet of that week to hold. It holds the project, and nobody sees its hours yet.
  await expect.poll(() => app.database.query<Row>(`select id from psa_project where id = '${project}' for update skip locked`), { interval: 5, timeout: 10_000 }).toEqual([]);
  expect(await app.database.query<Row>(`select id from psa_time_entry where psa_project = '${project}'`)).toEqual([]);
  expect(await corrected(job, 1.75)).toMatchObject({ data: { outcome: 'done', entries: 7, hours: 1.75, left: 0 } });
  expect(expectOk(await importing, 'import').data).toMatchObject({ ok: 7 });
  expect(await app.database.query<Row>(`select distinct bill_rate::float as rate, bill_amount::float as amount from psa_time_entry where psa_project_job = '${job}'`)).toEqual([{ rate: 150, amount: 37.5 }]);
});

test('when its time is up it says how many hours are left, and another run puts them right', async () => {
  const [ana] = team;
  const { project, job } = await mistyped('Two runs', [ana]);
  // 40 days of a quarter of an hour, and 30 more on one of them, from before a job took one time entry a day: more than one step for that timesheet, and more days than are named one by one.
  const days = Array.from({ length: 40 }, (_, at) => new Date(Date.parse(dated('2026-04-12')) - at * 86_400_000).toISOString().slice(0, 10)).sort();
  const rows = [...days, ...Array(30).fill(days[0])].map((day) => ({ psa_project: project, entry_date: day, hours: 0.25 }));
  expect(expectOk(await ana.user.call('POST', '/data/psa_time_entry/import', { format: 'json', rows: rows.slice(0, 40) }), 'import').data).toMatchObject({ ok: 40 });
  const [{ columns }] = await app.database.query<Row>(`select string_agg(quote_ident(column_name), ',') as columns from information_schema.columns where table_name = 'psa_time_entry' and column_name not in ('id', 'once_key')`);
  await app.database.query(`insert into psa_time_entry (id, ${columns}) select id || '-' || n, ${columns} from psa_time_entry, generate_series(1, 30) n where psa_project = '${project}' and entry_date = '${days[0]}'`);
  const sheets = await app.database.query<Row>(`select id from psa_timesheet where psa_project = '${project}' order by period_start`);
  expect(sheets.length).toBeGreaterThan(3);
  const months = new Map<string, number>();
  for (const { entry_date } of rows) months.set(entry_date.slice(0, 7), (months.get(entry_date.slice(0, 7)) ?? 0) + 0.25);
  expect((await correct(manager, job)).message).toContain(`17.5 hours will take the right price: ${days[0]} – ${days[39]}, ${[...months].map(([month, hours]) => `${month} (${hours})`).join(', ')}.`);

  // Something else holds the second timesheet until the time is up. Its step has begun by then and is finished; the third is not begun.
  const held = app.database.query(`do $$ begin perform 1 from psa_timesheet where id = '${sheets[1].id}' for update; perform pg_sleep(20); end $$`);
  const { data } = await corrected(job, 17.5);
  await held;
  const atRight = async () => (await app.database.query<Row>(`select count(*)::int as entries, sum(hours)::float as hours, sum(bill_amount)::float as amount from psa_time_entry where psa_project_job = '${job}' and bill_rate = 150`))[0];
  const first = await atRight();
  expect(data).toEqual({ outcome: 'partly', entries: first.entries, hours: first.hours, left: 17.5 - first.hours });
  const [{ done }] = await app.database.query<Row>(`select count(*)::int as done from psa_time_entry where psa_timesheet in ('${sheets[0].id}', '${sheets[1].id}')`);
  expect([first.entries, done > 30, done < 70], 'the whole of the first two timesheets').toEqual([done, true, true]);

  expect(await corrected(job, 17.5 - first.hours)).toMatchObject({ data: { outcome: 'done', entries: 70 - first.entries, left: 0 } });
  expect(await atRight()).toEqual({ entries: 70, hours: 17.5, amount: 2625 });
  expect((await changesOf(job)).map(({ entries, hours }) => [Number(entries), Number(hours)])).toEqual([[first.entries, first.hours], [70 - first.entries, 17.5 - first.hours]]);
});

test('it writes no row of anybody\'s week', async () => {
  const [ana] = team;
  const { project, job } = await mistyped('No week', [ana]);
  const monday = dated('2026-03-02');
  await ana.user.create('psa_person_week', { week_start: monday, nothing_to_book: true }); // so that the week has a row, which the hours reach
  const { id } = await book(ana, project, dated('2026-03-03'), 8);
  const week = async () => (await app.database.query<Row>(`select xmin::text, updated_at::text, not_submitted, nothing_to_book from psa_person_week where person = '${ana.id}' and week_start = '${monday}'`))[0];
  const before = await week();
  expect(before.nothing_to_book, 'the hours reached the week').toBe(false);
  await corrected(job, 8);
  expect(await entry(id)).toEqual([150, 8, 1200]);
  expect(await week()).toEqual(before);
});
