// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp } from '../kit/app';
import { addJob, inPeople, people, putOnJob, rateCard, staffedProject, type Person } from '../kit/people';

/**
 * What an hour costs: what the person costs on that day, otherwise the usual cost of the job, otherwise nothing that is known (rules 2, 3, 5 and 24 of
 * docs/phases/02/design.md). The days are those of the examples, a year earlier: nobody books hours after this week.
 */
type Row = Record<string, any>;
let app: RunningApp;
let manager: Person;
let finance: Person;
let team: Person[];
beforeAll(async () => {
  app = await startApp('objectstack.config.ts');
  [manager] = await people(app, 1, 'psa_project_manager');
  [finance] = await people(app, 1, 'psa_finance');
  team = await people(app, 8, 'psa_team_member');
  await inPeople(app, manager, { sees_cost: true });
});
afterAll(() => app?.stop());

const COSTS = '/data/psa_person_cost';
const one = async (sql: string) => {
  const rows = await app.database.query<Row>(sql);
  expect(rows, sql).toHaveLength(1);
  return rows[0];
};
const record = (answer: Answer, doing: string): Row => {
  const { data } = expectOk(answer, doing);
  return data.record ?? data;
};
const personOf = async (person: Person) => (await inPeople(app, person)).id;
const addCost = async (person: Person, valid_from: string, cost_rate: number) =>
  finance.user.create('psa_person_cost', { person: await personOf(person), valid_from, cost_rate });
/** A project with one job. `usual`: what an hour on it usually costs. */
const projectAt = async (name: string, on: Person[], usual?: number) => {
  const project = await staffedProject(app, manager, [], name);
  const card = await rateCard(app, `${name} card`, { bill_rate: 150, ...(usual !== undefined && { cost_rate: usual }) } as { bill_rate: number; cost_rate: number });
  const job = await addJob(app, manager, project.id, `${name} work`, { rate_card: card.id });
  for (const person of on) await putOnJob(app, manager, project.id, person, job);
  return { id: project.id, job };
};
const book = async (person: Person, project: string, entry_date: string, hours: number) =>
  record(await person.user.call('POST', '/data/psa_time_entry', { psa_project: project, entry_date, hours }), 'book');
/** As Finance reads an entry. */
const costOf = async (id: string) => {
  const { cost_source, cost_rate, cost_amount } = record(await finance.user.call('GET', `/data/psa_time_entry/${id}`), 'read');
  return [cost_source, cost_rate ?? null, cost_amount ?? null];
};
const submit = async (person: Person, sheet: string) => expectOk(await person.user.call('PATCH', `/data/psa_timesheet/${sheet}`, { status: 'submitted' }), 'submit');
const decide = async (sheet: string, decision: 'approve' | 'reject') => {
  const { id } = await one(`select id from sys_approval_request where status = 'pending' and record_id = '${sheet}'`);
  expectOk(await manager.user.call('POST', `/approvals/requests/${id}/${decision}`, { comment: 'Decided' }), decision);
};
/** What a project says of its cost. The contract value is 10,000. */
const shown = async (person: Person, project: string) => {
  const { id } = await one(`select id from psa_project_cost where psa_project = '${project}'`);
  const read = record(await person.user.call('GET', `/data/psa_project_cost/${id}`), 'read the margin');
  return [read.cost_incomplete, read.actual_labor_cost ?? null, read.gross_margin ?? null, read.gross_margin_percent ?? null];
};

describe('the cost of an hour', () => {
  test('is what the person costs on that day: example 11, before it is recalculated', async () => {
    const [ana] = team;
    const { id } = await projectAt('Example 11', [ana], 50);
    await addCost(ana, '2026-01-01', 80);
    await addCost(ana, '2026-04-01', 90);
    const march = await book(ana, id, '2026-03-31', 10);
    const april = await book(ana, id, '2026-04-01', 10);
    expect([await costOf(march.id), await costOf(april.id)]).toEqual([['person', 80, 800], ['person', 90, 900]]);
    await submit(ana, march.psa_timesheet);
    await decide(march.psa_timesheet, 'approve');
    expect(await shown(finance, id)).toEqual([false, 1700, 8300, 83]);
  });

  test('is that of the new day when the entry moves, and stays with any other change', async () => {
    const [, ben] = team;
    const { id } = await projectAt('Moved', [ben], 50);
    const { id: february } = await addCost(ben, '2026-02-01', 80);
    await addCost(ben, '2026-04-01', 90);
    const entry = await book(ben, id, '2026-03-31', 10);
    const change = async (values: Row) => {
      expectOk(await ben.user.call('PATCH', `/data/psa_time_entry/${entry.id}`, values), 'change');
      return costOf(entry.id);
    };
    expect(await change({ entry_date: '2026-04-01' })).toEqual(['person', 90, 900]);
    // To another week, and before the first cost of this person.
    expect(await change({ entry_date: '2026-01-31' })).toEqual(['usual', 50, 500]);
    expect(await change({ entry_date: '2026-02-01' })).toEqual(['person', 80, 800]);
    // The cost of that day is another one by now, and the entry keeps what it took.
    expectOk(await finance.user.call('PATCH', `${COSTS}/${february}`, { cost_rate: 85 }), 'another cost');
    expect(await change({ hours: 12 })).toEqual(['person', 80, 960]);
    expect(await change({ hours: 1.5, notes: 'Shorter', not_billable: true })).toEqual(['person', 80, 120]);
    // Nobody writes it, and nothing that somebody sends along is kept.
    await finance.user.call('PATCH', `/data/psa_time_entry/${entry.id}`, { cost_source: 'none', cost_rate: 1, cost_amount: 1 });
    await ben.user.call('PATCH', `/data/psa_time_entry/${entry.id}`, { cost_source: 'none', notes: 'Mine' });
    expect(await costOf(entry.id)).toEqual(['person', 80, 120]);
  });

  test('is the usual one of the job for who has none: example 12', async () => {
    const [, , cleo] = team;
    const { id } = await projectAt('Example 12', [cleo], 95);
    const entry = await book(cleo, id, '2026-03-04', 10);
    expect(await costOf(entry.id)).toEqual(['usual', 95, 950]);
  });

  test('of zero is one, and is rounded to the cent', async () => {
    const [, , , dan] = team;
    const { id } = await projectAt('Zero', [dan]);
    await addCost(dan, '2026-02-01', 0);
    await addCost(dan, '2026-03-01', 40.15);
    expect(await costOf((await book(dan, id, '2026-02-04', 10)).id)).toEqual(['person', 0, 0]);
    // By hand: 40.15 × 1.5 = 60.225.
    expect(await costOf((await book(dan, id, '2026-03-04', 1.5)).id)).toEqual(['person', 40.15, 60.23]);
    // The cost of an hour too: 80.335 is 80.34, and 80.34 × 1.5 = 120.51.
    await addCost(dan, '2026-04-01', 80.335);
    expect(await costOf((await book(dan, id, '2026-04-08', 1.5)).id)).toEqual(['person', 80.34, 120.51]);
  });

  test('is that of who worked it, and not of who enters it for them', async () => {
    const [, , , dan] = team;
    const { id } = await projectAt('For somebody else', [dan], 50);
    const { id: owner } = await one(`select id from sys_user where email = '${app.owner.email}'`);
    await addCost({ user: app.owner, id: owner }, '2026-01-01', 200);
    const sheet = await app.owner.create('psa_timesheet', { psa_project: id, owner_id: dan.id, period_start: '2026-03-09', period_end: '2026-03-15' });
    const entry = await app.owner.create('psa_time_entry', { psa_timesheet: sheet.id, psa_project: id, entry_date: '2026-03-11', hours: 2 });
    expect(await costOf(entry.id)).toEqual(['person', 40.15, 80.3]);
  });
});

describe('without any cost', () => {
  test('hours have none, and the project says so and shows no part of it as the whole: example 12', async () => {
    const [, , , , eva, finn] = team;
    const { id } = await projectAt('No cost', [eva, finn]);
    await addCost(finn, '2026-01-01', 60);
    const known = await book(finn, id, '2026-03-04', 10);
    await submit(finn, known.psa_timesheet);
    await decide(known.psa_timesheet, 'approve');
    const all = [false, 600, 9400, 94];
    expect(await shown(manager, id)).toEqual(all);

    const entry = await book(eva, id, '2026-03-04', 10);
    expect(await costOf(entry.id)).toEqual(['none', null, null]);
    expect(await one(`select cost_rate, cost_amount from psa_time_entry where id = '${entry.id}'`)).toEqual({ cost_rate: null, cost_amount: null });
    const sheet = async () => record(await finance.user.call('GET', `/data/psa_timesheet/${entry.psa_timesheet}`), 'read').total_cost ?? null;
    expect(await sheet()).toBeNull();
    // An hour with a cost beside it makes the sheet no more complete.
    await addCost(eva, '2026-03-05', 70);
    const later = await book(eva, id, '2026-03-05', 1);
    expect([await costOf(later.id), await sheet()]).toEqual([['person', 70, 70], null]);

    expect(await shown(manager, id), 'drafts count nowhere').toEqual(all);
    await submit(eva, entry.psa_timesheet);
    for (const reader of [manager, finance]) expect(await shown(reader, id), 'submitted').toEqual([true, null, null, null]);
    await decide(entry.psa_timesheet, 'reject');
    expect(await shown(manager, id), 'rejected').toEqual(all);
    expectOk(await eva.user.call('PATCH', `/data/psa_timesheet/${entry.psa_timesheet}`, { status: 'draft' }), 'open again');
    await submit(eva, entry.psa_timesheet);
    await decide(entry.psa_timesheet, 'approve');
    expect(await shown(manager, id), 'approved').toEqual([true, null, null, null]);

    // Who sees cost finds these projects in the list.
    const { data } = expectOk(await manager.user.call('POST', '/data/psa_project_cost/query', { where: { cost_incomplete: true } }), 'filter');
    expect(data.records.map((row: Row) => row.name)).toEqual(['No cost']);
  });

  test('weeks that are submitted in the same moment are all counted, and all gone when they are rejected', async () => {
    const some = team.slice(6);
    const { id } = await projectAt('At once', [...some, team[4], team[5]]);
    const entries = await Promise.all([...some, team[4], team[5]].map(async (person) => ({ person, entry: await book(person, id, '2025-11-05', 2) })));
    for (const { entry } of entries) expect(await costOf(entry.id)).toEqual(['none', null, null]);
    await Promise.all(entries.map(({ person, entry }) => submit(person, entry.psa_timesheet)));
    const count = async () => Number((await one(`select entries_without_cost from psa_project_cost where psa_project = '${id}'`)).entries_without_cost);
    expect([await count(), await shown(finance, id)]).toEqual([4, [true, null, null, null]]);
    await Promise.all(entries.map(({ entry }) => decide(entry.psa_timesheet, 'reject')));
    expect([await count(), await shown(finance, id)]).toEqual([0, [false, 0, 10000, 100]]);
  });
});

describe('the cost of a person', () => {
  const TAKEN = 'A record with the same “Person”, “Valid From” already exists';

  test('comes back from the recycle bin, unless another one has its day by then', async () => {
    const person = await personOf(team[7]);
    const { id } = await addCost(team[7], '2026-10-01', 80);
    const entry = expectOk(await finance.user.call('DELETE', `${COSTS}/${id}`), 'delete').data.recycleBinEntryId;
    const other = await addCost(team[7], '2026-10-01', 90);
    const restore = () => app.owner.call('POST', `${COSTS}/recycle-bin/${entry}/restore`);
    const held = () => app.database.query<Row>(`select id from psa_person_cost where person = '${person}' and valid_from = '2026-10-01'`);
    const refused = await restore();
    expect([refused.status, refused.message, await held()]).toEqual([409, expect.stringMatching(/^This record cannot be restored: another record now holds a value/), [{ id: other.id }]]);
    expectOk(await finance.user.call('DELETE', `${COSTS}/${other.id}`), 'delete the other');
    expectOk(await restore(), 'restore');
    expect(await held()).toEqual([{ id }]);
  });

  test('is changed and deleted, and no entry changes with it', async () => {
    const [, , , , , , gil] = team;
    const { id } = await projectAt('Kept', [gil], 50);
    const cost = await addCost(gil, '2026-01-01', 80);
    const other = await addCost(gil, '2026-06-01', 90);
    const approved = await book(gil, id, '2026-03-04', 10);
    await submit(gil, approved.psa_timesheet);
    await decide(approved.psa_timesheet, 'approve');
    await book(gil, id, '2026-03-11', 10);
    await book(gil, id, '2026-06-03', 10);
    const rows = async () => [
      await app.database.query(`select * from psa_time_entry where psa_project = '${id}' order by id`),
      await app.database.query(`select * from psa_timesheet where psa_project = '${id}' order by id`),
      await shown(finance, id),
    ];
    const before = await rows();
    expect((before[0] as Row[]).map((row) => Number(row.cost_amount)).sort()).toEqual([800, 800, 900]);
    expectOk(await finance.user.call('PATCH', `${COSTS}/${cost.id}`, { cost_rate: 85 }), 'another cost');
    expectOk(await finance.user.call('PATCH', `${COSTS}/${cost.id}`, { valid_from: '2026-04-01' }), 'another day');
    await addCost(gil, '2026-03-01', 99);
    expectOk(await finance.user.call('DELETE', `${COSTS}/${other.id}`), 'delete');
    expect(await rows()).toEqual(before);
    // The next booking takes what holds now.
    expect(await costOf((await book(gil, id, '2026-06-04', 1)).id)).toEqual(['person', 85, 85]);
  });

  test('has one row for a day, also when several are saved in the same moment', async () => {
    const person = await personOf(team[7]);
    const on = (day: string) => app.database.query<Row>(`select cost_rate::float from psa_person_cost where person = '${person}' and valid_from = '${day}'`);
    const answers = await Promise.all(Array.from({ length: 12 }, (_, at) => finance.user.call('POST', COSTS, { person, valid_from: '2026-07-01', cost_rate: 70 + at })));
    expect(answers.map((answer) => answer.status).sort()).toEqual([201, ...Array(11).fill(409)]);
    const won = answers.findIndex((answer) => answer.ok);
    expect(await on('2026-07-01')).toEqual([{ cost_rate: 70 + won }]);
    for (const answer of answers) if (!answer.ok) expect(answer.message).toBe(TAKEN);

    // Two that are moved to one day, and one that is brought by an import.
    const two = [await addCost(team[7], '2026-07-02', 1), await addCost(team[7], '2026-07-03', 2)];
    const moved = await Promise.all(two.map(({ id }) => finance.user.call('PATCH', `${COSTS}/${id}`, { valid_from: '2026-07-04' })));
    expect(moved.map((answer) => answer.status).sort()).toEqual([200, 409]);
    expect(await on('2026-07-04')).toHaveLength(1);
    const { data } = expectOk(await finance.user.call('POST', `${COSTS}/import`, { format: 'json', rows: [{ person, valid_from: '2026-07-01', cost_rate: 5 }, { person, valid_from: '2026-07-05', cost_rate: 6 }] }), 'import');
    expect(data).toMatchObject({ ok: 1, errors: 1 });
    expect([await on('2026-07-01'), await on('2026-07-05')]).toEqual([[{ cost_rate: 70 + won }], [{ cost_rate: 6 }]]);
  });

  test('is not below zero, and not left out', async () => {
    const person = await personOf(team[7]);
    for (const values of [{ cost_rate: -1 }, {}, { cost_rate: null }]) {
      expect((await finance.user.call('POST', COSTS, { person, valid_from: '2026-08-01', ...values })).status, JSON.stringify(values)).toBe(400);
    }
  });

  test('that is saved while hours are booked leaves each hour with one of the two, and its amount with it', async () => {
    const eight = team[7];
    const { id } = await projectAt('In one moment', [eight], 50);
    const cost = await addCost(eight, '2026-09-01', 80);
    const day = (at: number) => new Date(Date.UTC(2026, 8, 7 + at)).toISOString().slice(0, 10);
    const answers = await Promise.all(Array.from({ length: 12 }, (_, at) => (at % 3 === 2
      ? finance.user.call('PATCH', `${COSTS}/${cost.id}`, { cost_rate: at % 2 ? 90 : 80 })
      : eight.user.call('POST', '/data/psa_time_entry', { psa_project: id, entry_date: day(at), hours: 2 }))));
    for (const answer of answers) expectOk(answer, 'in one moment');
    const entries = await app.database.query<Row>(`select cost_source, cost_rate::float, cost_amount::float from psa_time_entry where psa_project = '${id}'`);
    expect(entries).toHaveLength(8);
    for (const entry of entries) {
      expect([80, 90]).toContain(entry.cost_rate);
      expect(entry).toMatchObject({ cost_source: 'person', cost_amount: entry.cost_rate * 2 });
    }
  });
});

test('nobody but a project accountant finds out what a person costs, or where the cost of an hour comes from', async () => {
  const [lead] = await people(app, 1, 'psa_delivery_lead');
  await inPeople(app, lead, { sees_cost: true });
  const person = await personOf(team[0]);
  const [entry] = await app.database.query<Row>(`select e.id, e.psa_timesheet from psa_time_entry e where e.owner_id = '${team[0].id}' limit 1`);
  const secrets = { psa_time_entry: ['cost_source', 'cost_rate', 'cost_amount'], psa_timesheet: ['total_cost', 'known_cost', 'entries_without_cost'] };
  // An administrator without a position reaches the rows, and no cost on them.
  for (const [name, user] of [['member', team[0].user], ['manager', manager.user], ['lead', lead.user], ['administrator', app.owner]] as const) {
    const rows = await user.call('POST', `${COSTS}/query`, { where: { person } });
    if (name === 'administrator') for (const row of expectOk(rows, 'the rows').data.records) expect(row).not.toHaveProperty('cost_rate');
    else expect([rows.status, (await user.call('POST', COSTS, { person, valid_from: '2026-12-01', cost_rate: 1 })).status], name).toEqual([403, 403]);
    for (const asked of [
      { where: { cost_rate: { $gt: 0 } } }, { orderBy: [{ field: 'cost_rate', order: 'asc' }] },
      { aggregations: [{ function: 'max', field: 'cost_rate', alias: 'n' }] }, { groupBy: ['cost_rate'], aggregations: [{ function: 'count', alias: 'n' }] },
    ]) expect((await user.call('POST', `${COSTS}/query`, asked)).status, `${name} ${JSON.stringify(asked)}`).toBe(403);
    const exported = await user.call('GET', `${COSTS}/export?format=json&fields=id,cost_rate`);
    if (exported.ok) for (const row of exported.data as Row[]) expect(row.cost_rate ?? null, name).toBeNull();
    for (const [object, id] of [['psa_time_entry', entry.id], ['psa_timesheet', entry.psa_timesheet]] as const) {
      const read = record(await user.call('GET', `/data/${object}/${id}`), `${name} reads ${object}`);
      for (const field of secrets[object]) {
        expect(read, name).not.toHaveProperty(field);
        expect((await user.call('POST', `/data/${object}/query`, { where: { [field]: { $ne: null } } })).status, `${name} asks for ${object}.${field}`).toBe(403);
      }
    }
    // By way of a record that they may read.
    for (const [object, where] of [['psa_time_entry', { 'psa_timesheet.total_cost': { $gt: 0 } }], ['psa_time_entry', { psa_timesheet: { total_cost: { $gt: 0 } } }]] as const) {
      expect((await user.call('POST', `/data/${object}/query`, { where })).ok, `${name} ${JSON.stringify(where)}`).toBe(false);
    }
    const { data } = expectOk(await user.call('POST', '/data/sys_activity/query', { limit: 500 }), 'activity');
    const told = (data.records as Row[]).filter((row) => row.object_name === 'psa_person_cost' || row.record_id === entry.id);
    expect(JSON.stringify(told), name).not.toMatch(/cost_rate|cost_source|cost_amount|Cost of an Hour|Cost Comes From/);
  }
});
