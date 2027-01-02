// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp, type User } from '../kit/app';
import { addJob, inPeople, people, putOnJob, rateCard, type Person } from '../kit/people';

/**
 * The jobs on a project (rules 1, 3, 4, 6 and 33 of docs/phases/02/design.md): which one an hour is booked on, what it is billed at, whether the
 * customer pays, and what was agreed at the start. Every number is worked out by hand.
 */
type Row = Record<string, any>;
let app: RunningApp;
let manager: Person;
let lead: Person;
let finance: Person;
let both: Person; // on both jobs of `shared`
let one: Person; // on the consultant alone
let customer: string;
/** Active, time and materials: a consultant at 150.00 and an architect at 250.00. The tests share it, and each takes weeks of its own. */
let shared: { id: string; consultant: string; architect: string };

beforeAll(async () => {
  app = await startApp('objectstack.config.ts');
  [manager] = await people(app, 1, 'psa_project_manager');
  [lead] = await people(app, 1, 'psa_delivery_lead');
  [finance] = await people(app, 1, 'psa_finance');
  [both, one] = await people(app, 2, 'psa_team_member');
  customer = (await manager.user.create('psa_customer', { name: 'Harbor' })).id;
  shared = await twoJobs('Shared');
});
afterAll(() => app?.stop());

const make = (name: string, more: Row = {}, by = manager) =>
  by.user.create('psa_project', { name, psa_customer: customer, kind: 'delivery', billing_type: 'time_and_materials', project_manager: manager.id, ...more });
const twoJobs = async (name: string, more: Row = {}) => {
  const { id } = await make(name, { status: 'active', ...more });
  const consultant = await addJob(app, manager, id, 'Consultant', { rate_card: (await rateCard(app, `${name} consultant`, { cost_rate: 60, bill_rate: 150 })).id });
  const architect = await addJob(app, manager, id, 'Architect', { rate_card: (await rateCard(app, `${name} architect`, { cost_rate: 120, bill_rate: 250 })).id });
  for (const [person, job] of [[both, consultant], [both, architect], [one, consultant]] as const) await putOnJob(app, manager, id, person, job);
  return { id, consultant, architect };
};
const book = (user: User, project: string, day: string, hours: number, more: Row = {}) =>
  user.call('POST', '/data/psa_time_entry', { psa_project: project, entry_date: day, hours, ...more });
const booked = async (user: User, project: string, day: string, hours: number, more: Row = {}) => {
  const { data } = expectOk(await book(user, project, day, hours, more), 'book');
  return (data.record ?? data).id as string;
};
const patch = (user: User, object: string, id: string, values: Row) => user.call('PATCH', `/data/${object}/${id}`, values);
const row = async (object: string, id: string) => (await app.database.query<Row>(`select * from ${object} where id = '${id}'`))[0];
const entry = async (id: string) => {
  const { psa_project_job: job, bill_rate, bill_amount, cost_rate, cost_amount } = await row('psa_time_entry', id);
  // Worked out when it is read, and stored nowhere.
  const { data } = expectOk(await finance.user.call('GET', `/data/psa_time_entry/${id}`), 'read');
  const { is_billable } = data.record ?? data;
  const number = (value: unknown) => (value === null ? null : Number(value));
  return { job, price: number(bill_rate), amount: number(bill_amount), cost_rate: number(cost_rate), cost: number(cost_amount), is_billable };
};
/** As the manager reads it: the amounts are worked out then. */
const jobAsRead = async (id: string) => {
  const { data } = expectOk(await manager.user.call('GET', `/data/psa_project_job/${id}`), 'read');
  return (data.record ?? data) as Row;
};
const approve = async (person: Person, entryId: string) => {
  const { psa_timesheet: sheet } = await row('psa_time_entry', entryId);
  expectOk(await patch(person.user, 'psa_timesheet', sheet, { status: 'submitted' }), 'submit');
  const [request] = await app.database.query<Row>(`select id from sys_approval_request where status = 'pending' and record_id = '${sheet}'`);
  expectOk(await manager.user.call('POST', `/approvals/requests/${request.id}/approve`, { comment: 'ok' }), 'approve');
  return sheet as string;
};
/** A week that no other test books in, as its days from Monday on. Nobody works more than 24 hours on a day. */
let weeks = 0;
const week = () => {
  const monday = Date.UTC(2026, 2, 2 + 7 * weeks++);
  return (at: number) => new Date(monday + at * 86_400_000).toISOString().slice(0, 10);
};
const refused = (answer: Answer) => [answer.status, answer.code, answer.message];

test('example 25: what is earned follows the job of the hours, keeps their price, and comes and goes with Billable', async () => {
  const day = week();
  const project = await twoJobs('Example 25');
  const earned = async () => Number((await row('psa_project', project.id)).billable_labor_amount ?? 0);
  const onTheJob = async () => Number((await jobAsRead(project.architect)).approved_amount);
  const id = await booked(both.user, project.id, day(2), 5, { psa_project_job: project.consultant });
  expect(await entry(id)).toMatchObject({ job: project.consultant, price: 150, amount: 750 });
  expectOk(await patch(both.user, 'psa_time_entry', id, { psa_project_job: project.architect }), 'another job');
  expect(await entry(id)).toMatchObject({ job: project.architect, price: 250, amount: 1250 });
  const sheet = await approve(both, id);
  expect([await earned(), await onTheJob()]).toEqual([1250, 1250]);

  expectOk(await patch(manager.user, 'psa_project_job', project.architect, { bill_rate: 300 }), 'another price');
  expect(await entry(id)).toMatchObject({ price: 250, amount: 1250 });
  expect([await earned(), await onTheJob()]).toEqual([1250, 1250]);

  for (const [is_billable, expected] of [[false, 0], [true, 1250]] as const) {
    expectOk(await patch(manager.user, 'psa_project_job', project.architect, { is_billable }), `billable: ${is_billable}`);
    expect(await entry(id)).toMatchObject({ price: 250, amount: 1250, is_billable });
    // The timesheet shows the hours at their price, and does not change after its approval.
    expect(Number((await row('psa_timesheet', sheet)).total_bill_amount)).toBe(1250);
    expect([await earned(), await onTheJob()]).toEqual([expected, expected]);
  }
  // The other way to say so, for the whole project.
  for (const [billing_type, expected] of [['non_billable', 0], ['fixed_fee', 1250], ['time_and_materials', 1250]] as const) {
    expectOk(await patch(manager.user, 'psa_project', project.id, { billing_type }), billing_type);
    expect([await earned(), await onTheJob()], billing_type).toEqual([expected, expected]);
  }
});

describe('the job that hours are booked on', () => {
  test('is filled in when the person has one, with its price and the usual cost', async () => {
    const day = week();
    const id = await booked(one.user, shared.id, day(2), 2);
    expect(await entry(id)).toEqual({ job: shared.consultant, price: 150, amount: 300, cost_rate: 60, cost: 120, is_billable: true });
  });

  test('is asked for when they have several', async () => {
    const day = week();
    expect(refused(await book(both.user, shared.id, day(2), 2))).toEqual([400, 'VALIDATION_FAILED',
      'There are several jobs for these hours on "Shared": Architect, Consultant. Choose one under Job.']);
    expect(await entry(await booked(both.user, shared.id, day(2), 2, { psa_project_job: shared.architect }))).toMatchObject({ job: shared.architect, price: 250 });
  });

  test('is one that they have', async () => {
    const day = week();
    const WRONG = [400, 'VALIDATION_FAILED',
      'The person of these hours is not on this job. On "Shared" they can book on: Consultant. Choose one of these, or ask the project manager to put them on the other one.'];
    expect(refused(await book(one.user, shared.id, day(3), 2, { psa_project_job: shared.architect }))).toEqual(WRONG);
    const id = await booked(one.user, shared.id, day(3), 2);
    expect(refused(await patch(one.user, 'psa_time_entry', id, { psa_project_job: shared.architect }))).toEqual(WRONG);
    expect(await entry(id)).toMatchObject({ job: shared.consultant, price: 150 });
    // An import goes the same way.
    const rows = [{ psa_project: shared.id, psa_project_job: shared.architect, entry_date: day(4), hours: 2 }];
    expect(expectOk(await one.user.call('POST', '/data/psa_time_entry/import', { format: 'json', rows }), 'import').data).toMatchObject({ ok: 0, errors: 1 });
  });

  test('is none when they are on the project without one, and the message says whom to ask', async () => {
    const day = week();
    const { id } = await make('Without a job', { status: 'active' });
    await manager.user.create('psa_project_member', { psa_project: id, person: one.id, responsibility: 'consultant' });
    expect(refused(await book(one.user, id, day(2), 2))).toEqual([400, 'VALIDATION_FAILED',
      'Hours on "Without a job" are booked on a job, and the person of these hours is on none there. Ask the project manager to put them on a job.']);
  });

  test('takes no more hours once it is inactive, and what is on it stays', async () => {
    const day = week();
    const project = await twoJobs('Inactive job');
    const id = await booked(both.user, project.id, day(2), 2, { psa_project_job: project.architect });
    expectOk(await patch(manager.user, 'psa_project_job', project.architect, { active: false }), 'inactive');
    expect(refused(await book(both.user, project.id, day(3), 2, { psa_project_job: project.architect }))[1]).toBe('VALIDATION_FAILED');
    // There is one left, so nothing has to be chosen.
    expect(await entry(await booked(both.user, project.id, day(3), 2))).toMatchObject({ job: project.consultant });
    expectOk(await patch(both.user, 'psa_time_entry', id, { hours: 3 }), 'more hours');
    expect(await entry(id)).toMatchObject({ job: project.architect, amount: 750 });
  });

  test('is taken again with another project, and a week moves only where the job is clear', async () => {
    const day = week();
    const [from, clear, unclear] = [await twoJobs('Moves from'), await make('Moves to', { status: 'active' }), await twoJobs('Two jobs there')];
    const job = await addJob(app, manager, clear.id, 'Analyst', { bill_rate: 175 });
    await putOnJob(app, manager, clear.id, both, job);
    const id = await booked(both.user, from.id, day(2), 2, { psa_project_job: from.architect });
    const { psa_timesheet: sheet } = await row('psa_time_entry', id);
    expect(refused(await patch(both.user, 'psa_timesheet', sheet, { psa_project: unclear.id }))).toEqual([400, 'VALIDATION_FAILED',
      'There are several jobs for these hours on "Two jobs there": Architect, Consultant. Choose one under Job.']);
    expect(await entry(id)).toMatchObject({ job: from.architect, price: 250 });
    expectOk(await patch(both.user, 'psa_timesheet', sheet, { psa_project: clear.id }), 'move');
    expect(await entry(id)).toMatchObject({ job, price: 175, amount: 350 });
    // One entry moves to a job that is named with it.
    expectOk(await patch(both.user, 'psa_time_entry', id, { psa_project: unclear.id, psa_project_job: unclear.consultant }), 'move one');
    expect(await entry(id)).toMatchObject({ job: unclear.consultant, price: 150, amount: 300 });
  });
});

test('price and cost are taken when hours are first saved and with another day, and with nothing else', async () => {
  const day = week();
  const project = await twoJobs('Price and cost');
  const id = await booked(one.user, project.id, day(2), 2);
  const { rate_card } = await row('psa_project_job', project.consultant);
  expectOk(await patch(manager.user, 'psa_project_job', project.consultant, { bill_rate: 180 }), 'price');
  expectOk(await patch(finance.user, 'psa_rate_card', rate_card, { bill_rate: 999, cost_rate: 70 }), 'card');
  for (const values of [{ hours: 4 }, { notes: 'More' }, { not_billable: true }, { not_billable: false }, { entry_date: day(2) }, { psa_project_job: project.consultant }]) {
    expectOk(await patch(one.user, 'psa_time_entry', id, values), JSON.stringify(values));
    expect(await entry(id), JSON.stringify(values)).toMatchObject({ price: 150, cost_rate: 60 });
  }
  expectOk(await patch(one.user, 'psa_time_entry', id, { entry_date: day(3) }), 'another day');
  // The price of the job, and not that of the card.
  expect(await entry(id)).toMatchObject({ price: 180, amount: 720, cost_rate: 70, cost: 280 });
  // Nobody writes them, whatever is sent.
  await patch(one.user, 'psa_time_entry', id, { hours: 1, bill_rate: 1, bill_amount: 1, cost_rate: 1, is_billable: false });
  expect(await entry(id)).toMatchObject({ price: 180, cost_rate: 70, is_billable: true });
});

test('hours on a job without a usual cost have no cost, which is not zero', async () => {
  const day = week();
  const { id } = await make('No cost', { status: 'active' });
  const card = await finance.user.create('psa_rate_card', { name: 'Without a cost', bill_rate: 100 });
  await putOnJob(app, manager, id, one, await addJob(app, manager, id, 'Uncosted', { rate_card: card.id }));
  expect(await entry(await booked(one.user, id, day(2), 2))).toMatchObject({ price: 100, amount: 200, cost_rate: null, cost: null });
});

describe('an hour is billable', () => {
  test.each([
    ['all three say so', {}, {}, {}, true],
    ['not on a project that is not billable', { billing_type: 'non_billable' }, {}, {}, false],
    ['not on an internal project', { kind: 'internal', billing_type: null, psa_customer: null }, {}, {}, false],
    ['not on a job that is not billable', {}, { is_billable: false }, {}, false],
    ['not when its person says so', {}, {}, { not_billable: true }, false],
  ] as [string, Row, Row, Row, boolean][])('when %s', async (name, project, job, hours, expected) => {
    const day = week();
    const { id } = await make(`Billable when ${name}`, { status: 'active', ...project });
    await putOnJob(app, manager, id, one, await addJob(app, manager, id, 'Job', job));
    const made = await booked(one.user, id, day(2), 2, hours);
    // It keeps its price in any case (rule 4).
    expect(await entry(made)).toMatchObject({ price: 100, amount: 200, is_billable: expected });
    await approve(one, made);
    expect(Number((await row('psa_project', id)).billable_labor_amount ?? 0)).toBe(expected ? 200 : 0);
  });

  test('for everybody on the job at once, also where time is closed, and not where the person said no', async () => {
    const project = await twoJobs('Closed and billable');
    const mine = await booked(one.user, project.id, '2021-03-03', 2);
    const never = await booked(one.user, project.id, '2021-03-04', 2, { not_billable: true });
    const other = await booked(both.user, project.id, '2021-03-03', 2, { psa_project_job: project.architect });
    const [{ id: settings }] = await app.database.query<Row>('select id from psa_settings');
    expectOk(await finance.user.action('psa_settings', 'close_time', { day: '2021-03-04', waiting: 0 }, settings), 'close');
    const now = async () => Promise.all([mine, never, other].map(async (id) => (await entry(id)).is_billable));
    expect(await now()).toEqual([true, false, true]);
    expectOk(await patch(manager.user, 'psa_project_job', project.consultant, { is_billable: false }), 'not billable');
    expect(await now()).toEqual([false, false, true]);
    expectOk(await patch(manager.user, 'psa_project_job', project.consultant, { is_billable: true }), 'billable');
    expect(await now()).toEqual([true, false, true]);
    expect(refused(await patch(one.user, 'psa_time_entry', mine, { not_billable: true }))[1]).toBe('RECORD_LOCKED');
  });

  test('also when there are very many of them', async () => {
    const { id } = await make('Two years of hours', { status: 'active' });
    const job = await addJob(app, manager, id, 'Operator');
    const crew = [both, one, ...(await people(app, 2, 'psa_team_member'))];
    for (const person of crew) await putOnJob(app, manager, id, person, job);
    // 4 people, 80 weeks, 5 days, one entry of five hours: 1,600 entries. Two weeks of one of them are approved: 50 hours at 100. Three of another are submitted: 75 hours.
    const day = (week: number, at: number) => new Date(Date.UTC(2024, 0, 1 + 7 * week + at)).toISOString().slice(0, 10);
    const rows = Array.from({ length: 400 }, (_, i) => ({ psa_project: id, entry_date: day(Math.floor(i / 5), i % 5), hours: 5 }));
    await Promise.all(crew.map(async (person) => {
      for (let at = 0; at < 400; at += 100) {
        expect(expectOk(await person.user.call('POST', '/data/psa_time_entry/import', { format: 'json', rows: rows.slice(at, at + 100) }), 'import').data).toMatchObject({ ok: 100 });
      }
    }));
    for (const week of [0, 1]) {
      const [first] = await app.database.query<Row>(`select id from psa_time_entry where psa_project = '${id}' and owner_id = '${one.id}' and entry_date = '${day(week, 0)}' limit 1`);
      await approve(one, first.id);
    }
    for (const week of [0, 1, 2]) {
      const [first] = await app.database.query<Row>(`select psa_timesheet from psa_time_entry where psa_project = '${id}' and owner_id = '${both.id}' and entry_date = '${day(week, 0)}' limit 1`);
      expectOk(await patch(both.user, 'psa_timesheet', first.psa_timesheet, { status: 'submitted' }), 'submit');
    }
    const state = async () => ({
      earned: Number((await row('psa_project', id)).billable_labor_amount),
      submitted: Number((await jobAsRead(job)).submitted_amount),
      sheets: (await app.database.query<Row>(`select count(*)::int as sheets, sum(total_bill_amount)::float as amount from psa_timesheet where psa_project = '${id}'`))[0],
    });
    const sheets = { sheets: 320, amount: 800_000 };
    expect(await state()).toEqual({ earned: 5000, submitted: 7500, sheets });
    const began = Date.now();
    for (const [object, what, values, earned, submitted] of [
      ['psa_project_job', job, { is_billable: false }, 0, 0], ['psa_project_job', job, { is_billable: true }, 5000, 7500],
      ['psa_project', id, { billing_type: 'non_billable' }, 0, 0], ['psa_project', id, { billing_type: 'fixed_fee' }, 5000, 7500],
    ] as [string, string, Row, number, number][]) {
      expectOk(await patch(manager.user, object, what, values), JSON.stringify(values));
      expect(await state(), JSON.stringify(values)).toEqual({ earned, submitted, sheets });
    }
    // Written hour by hour, one of these alone took the whole half minute that a hook has, and failed.
    expect(Date.now() - began).toBeLessThan(15_000);

    // All of it in one moment: a week is approved, everybody books on, and the job and the billing type change. The 25 hours are added at 100.
    const [waits] = await app.database.query<Row>(`select id, psa_timesheet from psa_time_entry where psa_project = '${id}' and owner_id = '${one.id}' and entry_date = '${day(2, 0)}' limit 1`);
    expectOk(await patch(one.user, 'psa_timesheet', waits.psa_timesheet, { status: 'submitted' }), 'submit');
    const [request] = await app.database.query<Row>(`select id from sys_approval_request where status = 'pending' and record_id = '${waits.psa_timesheet}'`);
    const from = Date.now();
    const answers = await Promise.all([
      manager.user.call('POST', `/approvals/requests/${request.id}/approve`, { comment: 'ok' }),
      ...crew.flatMap((person) => [day(4, 5), day(5, 5), day(81, 0)].map((date) => book(person.user, id, date, 1))),
      patch(manager.user, 'psa_project_job', job, { is_billable: false }),
      patch(lead.user, 'psa_project', id, { billing_type: 'time_and_materials' }),
    ]);
    expect(answers.filter((answer) => !answer.ok).map(refused)).toEqual([]);
    expect((await state()).earned).toBe(0);
    expectOk(await patch(manager.user, 'psa_project_job', job, { is_billable: true }), 'billable');
    expect(await state()).toEqual({ earned: 7500, submitted: 7500, sheets: { sheets: 324, amount: 801_200 } });
    expect(Date.now() - from).toBeLessThan(15_000);
  });

  test('and counts once its timesheet is approved, and no longer when that is undone', async () => {
    const day = week();
    const project = await twoJobs('Counted when approved');
    const earned = async () => Number((await row('psa_project', project.id)).billable_labor_amount ?? 0);
    const id = await booked(one.user, project.id, day(2), 2);
    await booked(one.user, project.id, day(3), 3, { not_billable: true });
    expect(await earned()).toBe(0);
    const sheet = await approve(one, id);
    expect(await earned()).toBe(300);
    const { total_hours, not_billable_hours, total_bill_amount } = await row('psa_timesheet', sheet);
    expect([total_hours, not_billable_hours, total_bill_amount].map(Number)).toEqual([5, 3, 300]);
    expectOk(await manager.user.action('psa_timesheet', 'send_back', { reason: 'One hour is missing' }, sheet), 'send back');
    expect(await earned()).toBe(0);
    expectOk(await patch(one.user, 'psa_time_entry', id, { hours: 4 }), 'correct');
    await approve(one, id);
    expect(await earned()).toBe(600);
  });

  test('as the job says now, when it comes back from the recycle bin', async () => {
    const day = week();
    const project = await twoJobs('Restored');
    // An administrator alone restores, and only on a timesheet that they created.
    await app.owner.create('psa_timesheet', { psa_project: project.id, owner_id: one.id, period_start: day(0), period_end: day(6) });
    const id = await booked(one.user, project.id, day(2), 2);
    await booked(one.user, project.id, day(3), 1); // without any hours the timesheet would go too
    const { data } = expectOk(await one.user.call('DELETE', `/data/psa_time_entry/${id}`), 'delete');
    expectOk(await patch(manager.user, 'psa_project_job', project.consultant, { is_billable: false }), 'not billable');
    expectOk(await app.owner.call('POST', `/data/psa_time_entry/recycle-bin/${data.recycleBinEntryId}/restore`, {}), 'restore');
    expect(await entry(id)).toMatchObject({ job: project.consultant, is_billable: false });
  });
});

test('hours are booked on an Unconfirmed project, and not on a Closed or Cancelled one', async () => {
  const day = week();
  const project = await twoJobs('Stages', { status: 'draft' });
  const id = await booked(one.user, project.id, day(2), 2);
  expect(await entry(id)).toMatchObject({ amount: 300, cost: 120 });
  const go = async (...stages: string[]) => { for (const status of stages) expectOk(await patch(manager.user, 'psa_project', project.id, { status }), status); };
  await go('active', 'completed');
  await booked(one.user, project.id, day(3), 2);
  await go('closed');
  const CLOSED = [409, 'RECORD_LOCKED', 'Stages is Closed, so no hours can be booked on it. Book them on an open project.'];
  expect(refused(await book(one.user, project.id, day(4), 2))).toEqual(CLOSED);
  expect(refused(await patch(one.user, 'psa_time_entry', id, { entry_date: day(4) }))).toEqual(CLOSED);
  // Hours that stand there are not made more either. They can be taken back.
  expect(refused(await patch(one.user, 'psa_time_entry', id, { hours: 20 }))).toEqual(CLOSED);
  expectOk(await patch(one.user, 'psa_time_entry', id, { hours: 1 }), 'fewer');
  expectOk(await one.user.call('DELETE', `/data/psa_time_entry/${id}`), 'delete');
  const cancelled = await twoJobs('Given up');
  await booked(one.user, cancelled.id, day(2), 2);
  expectOk(await patch(manager.user, 'psa_project', cancelled.id, { status: 'cancelled' }), 'cancel');
  expect(refused(await book(one.user, cancelled.id, day(3), 2))).toEqual([409, 'RECORD_LOCKED',
    'Given up is Cancelled, so no hours can be booked on it. Book them on an open project.']);
});

test('somebody who is not in People is put on no job and books nothing, and both messages say who adds them', async () => {
  const day = week();
  const [stranger] = await people(app, 1, 'psa_team_member');
  const row = { psa_project: shared.id, person: stranger.id, responsibility: 'consultant' };
  const NOT_IN_PEOPLE = 'This person is not in People yet, so they cannot be put on a job. Ask a project director or a project accountant to add them there first.';
  expect(refused(await manager.user.call('POST', '/data/psa_project_member', { ...row, psa_project_job: shared.consultant }))).toEqual([400, 'VALIDATION_FAILED', NOT_IN_PEOPLE]);
  const { id } = await manager.user.create('psa_project_member', row); // on the team, without a job
  expect(refused(await patch(manager.user, 'psa_project_member', id, { psa_project_job: shared.consultant }))).toEqual([400, 'VALIDATION_FAILED', NOT_IN_PEOPLE]);
  expect(refused(await book(stranger.user, shared.id, day(2), 2))).toEqual([403, 'FORBIDDEN',
    'The person of these hours is not in People yet, so nobody can book hours for them. Ask a project director or a project accountant to add them there.']);
  await inPeople(app, stranger);
  expectOk(await patch(manager.user, 'psa_project_member', id, { psa_project_job: shared.consultant }), 'put on the job');
  await booked(stranger.user, shared.id, day(2), 2);
});

describe('a job on a project', () => {
  test('takes its name and price from the rate card, and both can be changed for this project', async () => {
    const { id } = await make('Names and prices');
    const card = await rateCard(app, 'Surveyor', { cost_rate: 40, bill_rate: 90 });
    const plain = await manager.user.create('psa_project_job', { psa_project: id, rate_card: card.id });
    expect(await row('psa_project_job', plain.id)).toMatchObject({ name: 'Surveyor', is_billable: true, active: true });
    expect(Number((await row('psa_project_job', plain.id)).bill_rate)).toBe(90);
    const SAME = [409, 'DUPLICATE_VALUE', 'This project already has a job called "Surveyor". Give this one another name.'];
    expect(refused(await manager.user.call('POST', '/data/psa_project_job', { psa_project: id, rate_card: card.id }))).toEqual(SAME);
    // Two jobs of one rate card, at two prices.
    const second = await manager.user.create('psa_project_job', { psa_project: id, rate_card: card.id, name: 'Surveyor, nights', bill_rate: 120 });
    expect(refused(await patch(manager.user, 'psa_project_job', second.id, { name: ' Surveyor ' }))).toEqual(SAME);
    // A price of 0 is one.
    const free = await manager.user.create('psa_project_job', { psa_project: id, rate_card: card.id, name: 'For nothing', bill_rate: 0 });
    expect(Number((await row('psa_project_job', free.id)).bill_rate)).toBe(0);
    // Without one it is the usual one again.
    expectOk(await patch(manager.user, 'psa_project_job', second.id, { bill_rate: null }), 'no price');
    expect(Number((await row('psa_project_job', second.id)).bill_rate)).toBe(90);
  });

  test('stays on its project and its rate card', async () => {
    const other = await rateCard(app, 'Another card');
    for (const values of [{ rate_card: other.id }, { psa_project: (await make('Another project')).id }]) {
      expect(refused(await patch(manager.user, 'psa_project_job', shared.architect, values))).toEqual([400, 'VALIDATION_FAILED',
        'The project and the rate card of a job cannot be changed. Make this job inactive, and add another one.']);
    }
  });

  test('is not made of a rate card that is no longer active', async () => {
    const card = await rateCard(app, 'Retired');
    expectOk(await patch(finance.user, 'psa_rate_card', card.id, { active: false }), 'retire');
    expect(refused(await manager.user.call('POST', '/data/psa_project_job', { psa_project: shared.id, rate_card: card.id }))).toEqual([400, 'VALIDATION_FAILED',
      'This rate card is no longer active, so it cannot be added to a project. Choose another one.']);
  });

  test('gives somebody one row for each job, and only jobs of the same project', async () => {
    const staff = (job: string) => manager.user.call('POST', '/data/psa_project_member', { psa_project: shared.id, person: both.id, responsibility: 'consultant', psa_project_job: job });
    expect((await staff(shared.architect)).status).toBe(409);
    const elsewhere = await twoJobs('Elsewhere');
    expect(refused(await staff(elsewhere.consultant))).toEqual([400, 'VALIDATION_FAILED', 'This job belongs to another project. Choose a job of this project.']);
  });

  test('is given to nobody once it is inactive', async () => {
    const project = await twoJobs('Nobody more');
    expectOk(await patch(manager.user, 'psa_project_job', project.architect, { active: false }), 'inactive');
    const answer = await manager.user.call('POST', '/data/psa_project_member', { psa_project: project.id, person: one.id, responsibility: 'consultant', psa_project_job: project.architect });
    expect(refused(answer)).toEqual([400, 'VALIDATION_FAILED', 'This job is no longer active, so nobody is put on it any more. Choose another job.']);
  });

  test('comes back from the recycle bin with a record of its cost, and not beside another one of its name', async () => {
    const { id } = await make('Job restored');
    const card = await rateCard(app, 'Restored card', { cost_rate: 40, bill_rate: 90 });
    const gone = async () => {
      const job = await addJob(app, manager, id, 'Comes back', { rate_card: card.id });
      const { data } = expectOk(await app.owner.call('DELETE', `/data/psa_project_job/${job}`), 'delete');
      return { job, restore: () => app.owner.call('POST', `/data/psa_project_job/recycle-bin/${data.recycleBinEntryId}/restore`, {}) };
    };
    const [first, second] = [await gone(), await gone()];
    expectOk(await first.restore(), 'restore');
    const costs = await app.database.query<Row>(`select c.name, c.budget_cost_rate::float as rate, p.psa_project as project from psa_job_cost c join psa_project_cost p on p.id = c.project_cost where c.psa_project_job = '${first.job}'`);
    expect(costs).toEqual([{ name: 'Comes back', rate: 40, project: id }]);
    expect(refused(await second.restore())).toEqual([409, 'DUPLICATE_VALUE', 'This project already has a job called "Comes back". Give this one another name.']);
  });

  test('comes back with its project, and has one record of its cost', async () => {
    const project = await twoJobs('Project restored', { status: 'draft' });
    const { data } = expectOk(await app.owner.call('DELETE', `/data/psa_project/${project.id}`), 'delete');
    expectOk(await app.owner.call('POST', `/data/psa_project/recycle-bin/${data.recycleBinEntryId}/restore`, {}), 'restore');
    const costs = await app.database.query<Row>(`select j.name, c.budget_cost_rate::float as rate from psa_project_job j join psa_job_cost c on c.psa_project_job = j.id where j.psa_project = '${project.id}' order by j.name`);
    expect(costs).toEqual([{ name: 'Architect', rate: 120 }, { name: 'Consultant', rate: 60 }]);
  });

  test('that is deleted gets no hours back from the recycle bin', async () => {
    const day = week();
    const project = await twoJobs('Gone for the hours');
    await app.owner.create('psa_timesheet', { psa_project: project.id, owner_id: one.id, period_start: day(0), period_end: day(6) });
    await putOnJob(app, manager, project.id, one, project.architect);
    const id = await booked(one.user, project.id, day(2), 2, { psa_project_job: project.consultant });
    await booked(one.user, project.id, day(3), 1, { psa_project_job: project.architect }); // without any hours the timesheet would go too
    const { data } = expectOk(await one.user.call('DELETE', `/data/psa_time_entry/${id}`), 'delete');
    for (const member of await app.database.query<Row>(`select id from psa_project_member where psa_project_job = '${project.consultant}'`)) {
      expectOk(await manager.user.call('DELETE', `/data/psa_project_member/${member.id}`), 'take off the job');
    }
    expectOk(await manager.user.call('DELETE', `/data/psa_project_job/${project.consultant}`), 'delete the job');
    expect(refused(await app.owner.call('POST', `/data/psa_time_entry/recycle-bin/${data.recycleBinEntryId}/restore`, {}))).toEqual([409, 'RECORD_LOCKED',
      'The job of these hours has been deleted, so they cannot be restored. Enter them again on another job.']);
  });

  test('cannot be deleted with hours or people on it, and is gone with its cost otherwise', async () => {
    const project = await twoJobs('Deleted job');
    expect((await manager.user.call('DELETE', `/data/psa_project_job/${project.architect}`)).ok).toBe(false);
    expect(await app.database.query(`select name from psa_job_cost where psa_project_job = '${project.architect}'`)).toEqual([{ name: 'Architect' }]);
    const unused = await addJob(app, manager, project.id, 'Unused');
    const costs = async () => (await app.database.query(`select id from psa_job_cost where psa_project_job = '${unused}'`)).length;
    expect(await costs()).toBe(1);
    expectOk(await manager.user.call('DELETE', `/data/psa_project_job/${unused}`), 'delete');
    expect(await costs()).toBe(0);
  });

  test('goes with its project, and with its people', async () => {
    const project = await twoJobs('Deleted project', { status: 'draft' });
    expectOk(await app.owner.call('DELETE', `/data/psa_project/${project.id}`), 'delete');
    for (const object of ['psa_project_job', 'psa_project_member', 'psa_project_cost']) {
      expect(await app.database.query(`select id from ${object} where psa_project = '${project.id}'`), object).toEqual([]);
    }
  });

  test('keeps the cost of an hour for the budget of the day when it was added, which Finance alone sees and changes', async () => {
    const project = await twoJobs('Budget cost');
    await inPeople(app, manager, { sees_cost: true });
    const [{ id }] = await app.database.query<Row>(`select id from psa_job_cost where psa_project_job = '${project.architect}'`);
    const kept = async () => Number((await row('psa_job_cost', id)).budget_cost_rate);
    const { rate_card } = await row('psa_project_job', project.architect);
    expectOk(await patch(finance.user, 'psa_rate_card', rate_card, { cost_rate: 130 }), 'another usual cost');
    expect(await kept()).toBe(120);
    const read = async (user: User) => {
      const answer = await user.call('GET', `/data/psa_job_cost/${id}`);
      return answer.ok ? { ...(answer.data.record ?? answer.data) } : answer.status;
    };
    // The manager sees the cost of their project, and not what an hour of a job costs.
    expect(await read(manager.user)).toMatchObject({ id, name: 'Architect' });
    expect(await read(manager.user)).not.toHaveProperty('budget_cost_rate');
    expect(await read(one.user)).toBe(403);
    expect((await patch(manager.user, 'psa_job_cost', id, { budget_cost_rate: 1 })).ok).toBe(false);
    expect((await patch(app.owner, 'psa_job_cost', id, { budget_cost_rate: 1 })).ok).toBe(false);
    expect(await kept()).toBe(120);
    expectOk(await patch(finance.user, 'psa_job_cost', id, { budget_cost_rate: 125 }), 'change');
    expect(await kept()).toBe(125);
    const elsewhere = (await app.database.query<Row>(`select id from psa_project_cost where psa_project = '${shared.id}'`))[0].id;
    expect(refused(await patch(finance.user, 'psa_job_cost', id, { project_cost: elsewhere }))).toEqual([400, 'VALIDATION_FAILED', 'The cost of a job stays with the project of the job.']);
    expectOk(await patch(manager.user, 'psa_project_job', project.architect, { name: 'Lead Architect' }), 'rename');
    expect((await row('psa_job_cost', id)).name).toBe('Lead Architect');
    await inPeople(app, manager, { sees_cost: false });
    expect(await read(manager.user)).toBe(404);
  });
});

describe('what was agreed at the start', () => {
  const kept = async (project: string) => {
    const { original_contract_value: value, original_billing_cap: cap } = await row('psa_project', project);
    return [value, cap].map((one) => (one === null ? null : Number(one)));
  };
  const hours = async (job: string) => {
    const { original_budget_hours: budget } = await row('psa_project_job', job);
    return budget === null ? null : Number(budget);
  };
  const change = async (project: string, values: Row) => expectOk(await patch(manager.user, 'psa_project', project, values), JSON.stringify(values));
  const plan = async (job: string, budget_hours: number) => expectOk(await patch(manager.user, 'psa_project_job', job, { budget_hours }), 'budget hours');

  test('is kept when the project is confirmed, and stays when it is completed and opened again', async () => {
    const { id } = await make('Agreed', { planned_revenue: 1000, billing_cap: 900 });
    const job = await addJob(app, manager, id, 'Planned', { budget_hours: 300 });
    await change(id, { planned_revenue: 60000, billing_cap: 50000 });
    await plan(job, 400);
    expect([await kept(id), await hours(job)]).toEqual([[null, null], null]); // nothing is agreed yet
    await change(id, { status: 'active' });
    expect([await kept(id), await hours(job)]).toEqual([[60000, 50000], 400]);
    await change(id, { planned_revenue: 70000, billing_cap: 65000 });
    await plan(job, 450);
    for (const status of ['on_hold', 'active', 'completed', 'active']) await change(id, { status });
    expect([await kept(id), await hours(job)]).toEqual([[60000, 50000], 400]);
    expect(Number((await row('psa_project', id)).planned_revenue)).toBe(70000);
  });

  test('counts from the day on which a project is created as Active, and what is first entered on that day is kept too', async () => {
    const { id } = await make('Born active', { status: 'active', planned_revenue: 5000 });
    expect(await kept(id)).toEqual([5000, null]);
    await change(id, { billing_cap: 4000 });
    await change(id, { billing_cap: 4500, planned_revenue: 6000 });
    expect(await kept(id)).toEqual([5000, 4000]);
    const [with_hours, later] = [await addJob(app, manager, id, 'With hours', { budget_hours: 10 }), await addJob(app, manager, id, 'Hours later')];
    expect([await hours(with_hours), await hours(later)]).toEqual([10, null]);
    await plan(later, 20);
    for (const job of [with_hours, later]) await plan(job, 99);
    expect([await hours(with_hours), await hours(later)]).toEqual([10, 20]);
  });

  test('is none for what comes on a later day', async () => {
    // From the last place on earth where a day ends to the first where it begins it is always another day.
    const zone = async (timezone: string) => expectOk(await app.owner.call('PUT', '/../settings/localization', { timezone }), timezone);
    await zone('Pacific/Pago_Pago');
    const { id } = await make('Days go by', { status: 'active' });
    const first = await addJob(app, manager, id, 'First day');
    await zone('Pacific/Kiritimati');
    const added = await addJob(app, manager, id, 'Next day', { budget_hours: 30 });
    await plan(first, 40);
    await change(id, { planned_revenue: 5000, billing_cap: 4000 });
    expect([await kept(id), await hours(first), await hours(added)]).toEqual([[null, null], null, null]);
    await zone('UTC');
  });

  test('is written by nobody over HTTP, whatever door they take', async () => {
    const { id } = await make('Doors', { status: 'active', planned_revenue: 5000, billing_cap: 4000 });
    const draft = await make('Doors, a draft', { original_contract_value: 1, original_billing_cap: 1, confirmed_on: '2020-01-01' });
    const job = await addJob(app, manager, id, 'Kept', { budget_hours: 10 });
    const open = await addJob(app, manager, draft.id, 'Open', { original_budget_hours: 1 });
    const state = async () => [await kept(id), await hours(job), await kept(draft.id), await hours(open), (await row('psa_project', draft.id)).confirmed_on];
    const expected = [[5000, 4000], 10, [null, null], null, null];
    expect(await state()).toEqual(expected);
    const values = { original_contract_value: 7, original_billing_cap: 7, confirmed_on: '2020-01-01' };
    for (const { user } of [manager, lead, finance, { user: app.owner }]) {
      for (const project of [id, draft.id]) {
        await patch(user, 'psa_project', project, values);
        await user.call('POST', '/data/psa_project/import', { format: 'json', writeMode: 'update', matchFields: ['id'], rows: [{ id: project, ...values }] });
        await user.call('POST', '/batch', { operations: [{ object: 'psa_project', action: 'update', id: project, data: values }] });
        await user.call('POST', '/data/psa_project/batch', { operation: 'update', records: [{ id: project, data: values }] });
      }
      for (const one of [job, open]) {
        await patch(user, 'psa_project_job', one, { original_budget_hours: 7 });
        await user.call('POST', '/data/psa_project_job/import', { format: 'json', writeMode: 'update', matchFields: ['id'], rows: [{ id: one, original_budget_hours: 7 }] });
        await user.call('POST', '/batch', { operations: [{ object: 'psa_project_job', action: 'update', id: one, data: { original_budget_hours: 7 } }] });
      }
      expect(await state(), user.email).toEqual(expected);
    }
    // A copy of a project was agreed by nobody yet.
    const copy = await manager.user.call('POST', `/data/psa_project/${id}/clone`, { name: 'A copy', status: 'draft' });
    if (copy.ok) {
      const made = copy.data.record?.id ?? copy.data.id;
      expect([(await row('psa_project', made)).status, await kept(made)]).toEqual(['draft', [null, null]]);
    }
  });
});
