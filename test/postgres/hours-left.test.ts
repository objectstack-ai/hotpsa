// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp, type User } from '../kit/app';
import { ProjectJobViews } from '../../src/views/project_job.view';
import { addJob, inPeople, people, putOnJob, rateCard, staffedProject, type Person } from '../kit/people';

/**
 * The hours left of a job, what they cost and bring, and what the estimate says (rules 13 to 17 of docs/phases/02/design.md). An hour costs 80 and is
 * billed at 150, as in docs/phases/02/examples.md, where the numbers of the examples come from. The others are worked out by hand.
 */
type Row = Record<string, any>;
let app: RunningApp;
let manager: Person;
let colleague: Person; // a project manager who is on the team of a project that somebody else manages
let lead: Person;
let finance: Person;
let team: Person[];
beforeAll(async () => {
  app = await startApp('objectstack.config.ts');
  [manager, colleague] = await people(app, 2, 'psa_project_manager');
  [lead] = await people(app, 1, 'psa_delivery_lead');
  [finance] = await people(app, 1, 'psa_finance');
  team = await people(app, 30, 'psa_team_member');
  await inPeople(app, manager, { sees_cost: true });
});
afterAll(() => app?.stop());

/** The Monday of a week of its own for each time that somebody books: nobody has more than 24 hours on a day. */
let weeks = 0;
const nextWeek = () => new Date(Date.parse('2026-03-30') - (weeks += 1) * 7 * 86_400_000).toISOString().slice(0, 10);
const after = (day: string, days: number) => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);

const record = (answer: Answer, doing: string): Row => {
  const { data } = expectOk(answer, doing);
  return data.record ?? data;
};
const patch = (person: Person, object: string, id: string, values: Row) => person.user.call('PATCH', `/data/${object}/${id}`, values);
const read = async (person: Person, job: string) => record(await person.user.call('GET', `/data/psa_project_job/${job}`), 'read the job');
const today = async () => (await app.database.query<Row>(`select (now() at time zone 'utc')::date::text as today`))[0].today as string;
const num = (value: unknown) => (value === null || value === undefined ? null : Number(value));
/** Hours left, and what the estimate says. */
const leftOf = async (job: string) => {
  const { hours_left, estimate_mark } = await read(manager, job);
  return [num(hours_left), estimate_mark ?? null];
};
/** Approved cost, submitted cost, cost left, and whether that is estimated. */
const costOf = async (person: Person, job: string) => {
  const [{ id }] = await app.database.query<Row>(`select id from psa_job_cost where psa_project_job = '${job}'`);
  const { approved_cost, submitted_cost, cost_left, cost_left_estimated } = record(await person.user.call('GET', `/data/psa_job_cost/${id}`), 'read the cost');
  return [num(approved_cost), num(submitted_cost), num(cost_left), cost_left_estimated];
};
const estimate = (person: Person | User, job: string, hours: unknown) => ('user' in person ? person.user : person).action('psa_project_job', 'estimate_hours_left', { hours_left: hours }, job);
/** Books hours in one week, 20 a day, and submits it. Answers the timesheet. */
const submitted = async (person: Person, project: string, job: string, hours: number) => {
  const monday = nextWeek();
  let sheet = '';
  for (let day = 0; day * 20 < hours; day += 1) {
    const entry = record(await person.user.call('POST', '/data/psa_time_entry', {
      psa_project: project, psa_project_job: job, entry_date: after(monday, day), hours: Math.min(20, hours - day * 20),
    }), 'book');
    sheet = entry.psa_timesheet;
  }
  expectOk(await patch(person, 'psa_timesheet', sheet, { status: 'submitted' }), 'submit');
  return sheet;
};
const decide = async (sheet: string, decision: 'approve' | 'reject') => {
  const [{ id }] = await app.database.query<Row>(`select id from sys_approval_request where status = 'pending' and record_id = '${sheet}'`);
  expectOk(await manager.user.call('POST', `/approvals/requests/${id}/${decision}`, { comment: 'Decided' }), decision);
};
const approved = async (person: Person, project: string, job: string, hours: number) => {
  const sheet = await submitted(person, project, job, hours);
  await decide(sheet, 'approve');
  return sheet;
};
/** An administrator starts the nightly run for a day. */
const nightly = async (day: string) => {
  const { runId } = expectOk(await app.owner.call('POST', '/automation/nightly_by_hand/trigger', {}), 'start the nightly run').data;
  return expectOk(await app.owner.call('POST', `/automation/nightly_by_hand/runs/${runId}/resume`, { inputs: { day } }), 'run it');
};
/** An administrator deletes a record. Answers what restores it. */
const deleted = async (object: string, id: string) => {
  const { recycleBinEntryId } = expectOk(await app.owner.call('DELETE', `/data/${object}/${id}`), 'delete').data;
  return async () => expectOk(await app.owner.call('POST', `/data/${object}/recycle-bin/${recycleBinEntryId}/restore`, {}), 'restore');
};
/** A project under way with one job. */
const projectWith = async (name: string, on: Person[], job: Row = {}, project: Row = { billing_type: 'fixed_fee' }, cost: number | null = 80) => {
  const { id } = await staffedProject(app, manager, [], name);
  expectOk(await patch(manager, 'psa_project', id, project), 'the project');
  const card = await rateCard(app, `${name} card`, { bill_rate: 150, cost_rate: cost } as { bill_rate: number; cost_rate: number });
  const one = await addJob(app, manager, id, `${name} work`, { rate_card: card.id, ...job });
  for (const person of on) await putOnJob(app, manager, id, person, one);
  return { id, job: one, card: card.id };
};

describe('the examples', () => {
  test('10: an estimate goes down by itself, grows old, and is used up', async () => {
    const [ana, ben] = team;
    const { id, job } = await projectWith('Example 10', [ana, ben], { budget_hours: 400 });
    expect(await leftOf(job)).toEqual([400, 'not_estimated']);
    await approved(ana, id, job, 100);
    await approved(ben, id, job, 100);
    expect(await leftOf(job)).toEqual([200, 'not_estimated']);
    expectOk(await estimate(manager, job, 300), 'estimate');
    expect(await leftOf(job)).toEqual([300, null]);
    expect(await costOf(manager, job)).toEqual([16000, 0, 24000, false]);
    expect(await read(manager, job)).toMatchObject({ estimated_on: await today() });
    for (const [week, left] of [250, 200, 150, 100].entries()) {
      await approved(week % 2 ? ana : ben, id, job, 50);
      expect(await leftOf(job), `after week ${week + 1}`).toEqual([left, null]);
      expect(num((await read(manager, job)).expected_hours)).toBe(500);
      // All 500 hours cost 40,000.00 after each week.
      expect(await costOf(manager, job)).toEqual([(500 - left) * 80, 0, left * 80, false]);
    }
    await nightly(after(await today(), 28));
    expect(await leftOf(job)).toEqual([100, 'out_of_date']);
    await approved(ana, id, job, 100);
    await approved(ben, id, job, 20);
    expect(await leftOf(job)).toEqual([0, 'used_up']);
    expect(await costOf(manager, job)).toEqual([41600, 0, 0, false]);
  });

  test('7: each job has its own average cost', async () => {
    const [, , cleo, dan] = team;
    const { id, job: architect } = await projectWith('Example 7', [cleo], {}, { billing_type: 'fixed_fee' }, 120);
    const consultant = await addJob(app, manager, id, 'Consultant', { rate_card: (await rateCard(app, 'Consultant at 60', { bill_rate: 150, cost_rate: 60 })).id });
    await putOnJob(app, manager, id, dan, consultant);
    await approved(cleo, id, architect, 100);
    await approved(dan, id, consultant, 100);
    expectOk(await estimate(manager, architect, 100), 'architect');
    expectOk(await estimate(manager, consultant, 200), 'consultant');
    // Together 18,000.00 so far and 24,000.00 left: 42,000.00 when it is done.
    expect([await costOf(manager, architect), await costOf(manager, consultant)]).toEqual([[12000, 0, 12000, false], [6000, 0, 12000, false]]);
  });

  test('22: 30 people save and submit 3 hours each at the same moment, and 10 of 100 are left', async () => {
    const { id, job } = await projectWith('Example 22', team);
    expectOk(await estimate(manager, job, 100), 'estimate');
    const day = nextWeek();
    await Promise.all(team.map(async (person) => {
      const entry = record(await person.user.call('POST', '/data/psa_time_entry', { psa_project: id, entry_date: day, hours: 3 }), 'book');
      expectOk(await patch(person, 'psa_timesheet', entry.psa_timesheet, { status: 'submitted' }), 'submit');
    }));
    expect(await leftOf(job)).toEqual([10, null]);
    // 90 × 80 wait for approval. None is approved yet, so the 10 left count at the usual cost.
    expect(await costOf(manager, job)).toEqual([0, 7200, 800, true]);
  });
});

describe('an estimate', () => {
  test('is out of date on the 15th day when hours were added since, without anybody saving anything', async () => {
    const [ana] = team;
    const { id, job } = await projectWith('Fifteen days', [ana]);
    const { job: quiet } = await projectWith('Quiet', []);
    for (const one of [job, quiet]) expectOk(await estimate(manager, one, 50), 'estimate');
    await submitted(ana, id, job, 5);
    for (const [days, mark] of [[14, null], [15, 'out_of_date'], [14, null]] as const) {
      await nightly(after(await today(), days));
      expect(await leftOf(job), `${days} days later`).toEqual([45, mark]);
      expect(await leftOf(quiet), `${days} days later, without hours`).toEqual([50, null]);
    }
    await nightly(after(await today(), 15));
    expectOk(await estimate(manager, job, 45), 'the same number, entered again');
    expect(await leftOf(job)).toEqual([45, null]);
  });

  test('is out of date with the next booking, where no night runs', async () => {
    const [ana, ben] = team;
    const clock = resolve(import.meta.dirname, '../kit/clock.cjs');
    const jobs = [];
    for (const days of [14, 15]) {
      const { id, job } = await projectWith(`Booked after ${days} days`, [ana, ben]);
      // Another server, whose clock is that many days back.
      const then = await app.startAnother(undefined, { NODE_OPTIONS: `--require ${clock}`, TEST_CLOCK_SHIFT: String(-days * 86_400_000) });
      expectOk(await estimate(manager.user.at(then), job, 50), 'estimate');
      await app.kill(then);
      expect(await read(manager, job)).toMatchObject({ estimated_on: after(await today(), -days), estimate_mark: null });
      await submitted(ana, id, job, 5);
      jobs.push(await leftOf(job));
    }
    expect(jobs).toEqual([[45, null], [45, 'out_of_date']]);
  });

  test('takes the hours that are done at that moment, also when somebody books while the dialog is open', async () => {
    const [ana, ...others] = team.slice(0, 8);
    const { id, job } = await projectWith('While it is open', [ana, ...others]);
    await submitted(ana, id, job, 10);
    await read(manager, job); // the dialog opens
    await submitted(ana, id, job, 6);
    expectOk(await estimate(manager, job, 40), 'estimate');
    expect(await read(manager, job)).toMatchObject({ expected_hours: 56, estimated_done_hours: 16, hours_left: 40, estimate_mark: null });
    // And in the very same moment: whichever comes first, none of the hours is lost or counted twice.
    const day = nextWeek();
    const sheets = await Promise.all(others.map(async (person) => record(await person.user.call('POST', '/data/psa_time_entry', { psa_project: id, entry_date: day, hours: 2 }), 'book').psa_timesheet));
    (await Promise.all([
      ...others.map((person, i) => patch(person, 'psa_timesheet', sheets[i], { status: 'submitted' })),
      estimate(manager, job, 100),
    ])).forEach((answer) => expectOk(answer, 'submit and estimate'));
    const now = await read(manager, job);
    expect(Number(now.submitted_hours)).toBe(30);
    expect(Number(now.expected_hours)).toBe(Number(now.estimated_done_hours) + 100);
    expect(Number(now.hours_left)).toBe(Number(now.expected_hours) - 30);
  });

  test('is entered by the manager of the project and a project director, and by nobody else', async () => {
    const [ana] = team;
    const { job } = await projectWith('Who may', [ana, colleague], { budget_hours: 40 });
    for (const person of [ana, colleague, finance]) {
      expect((await estimate(person, job, 7)).ok, 'the button').toBe(false);
      expect((await patch(person, 'psa_project_job', job, { hours_left: 7 })).ok, 'the field').toBe(false);
    }
    expect(await leftOf(job)).toEqual([40, 'not_estimated']);
    for (const [person, hours] of [[manager, 12.5], [lead, 20]] as const) {
      expectOk(await estimate(person, job, hours), 'estimate');
      expect(await leftOf(job)).toEqual([hours, null]);
    }
    // What follows from it is written by nobody.
    await patch(manager, 'psa_project_job', job, { expected_hours: 1, estimated_on: '2020-01-01', estimated_done_hours: 9, estimate_mark: 'used_up', amount_left: 9, estimate_checked_on: '2030-01-01', project_manager: ana.id });
    expect(await read(manager, job)).toMatchObject({ expected_hours: 20, estimated_on: await today(), estimated_done_hours: 0, estimate_mark: null, amount_left: 3000, project_manager: manager.id });
    for (const hours of [-1, null, '']) expect((await estimate(manager, job, hours)).ok, String(hours)).toBe(false);
    expect(await leftOf(job)).toEqual([20, null]);
    // A team member reads the hours and no amount.
    const mine = await read(ana, job);
    expect(num(mine.hours_left)).toBe(20);
    expect(mine).not.toHaveProperty('amount_left');
  });
});

describe('a job with neither budget hours nor an estimate', () => {
  test('misses an estimate on a fixed fee, and elsewhere has no forecast', async () => {
    const { id, job } = await projectWith('Neither', []);
    expect(await leftOf(job)).toEqual([null, 'missing']);
    expect(await costOf(manager, job)).toEqual([0, 0, null, false]);
    expect(num((await read(manager, job)).amount_left)).toBe(null);
    expectOk(await manager.user.action('psa_project', 'change_billing_type', { billing_type: 'time_and_materials' }, id), 'time and materials');
    expect(await leftOf(job)).toEqual([null, 'no_forecast']);
    expectOk(await manager.user.action('psa_project', 'change_billing_type', { billing_type: 'fixed_fee' }, id), 'fixed fee');
    expect(await leftOf(job)).toEqual([null, 'missing']);

    expectOk(await patch(manager, 'psa_project_job', job, { active: false }), 'inactive');
    expect(await leftOf(job)).toEqual([0, null]);
    expectOk(await patch(manager, 'psa_project_job', job, { active: true }), 'active');
    expect(await leftOf(job)).toEqual([null, 'missing']);

    // Zero is known, as budget hours and as hours left.
    expectOk(await patch(manager, 'psa_project_job', job, { budget_hours: 0 }), 'no budget');
    expect(await leftOf(job)).toEqual([0, 'not_estimated']);
    expectOk(await patch(manager, 'psa_project_job', job, { budget_hours: null }), 'not known');
    expect(await leftOf(job)).toEqual([null, 'missing']);
    expectOk(await estimate(manager, job, 0), 'nothing left');
    expect(await leftOf(job)).toEqual([0, null]);
  });

  test('says nothing once the project is over, and says it again when that is opened again', async () => {
    const { id, job } = await projectWith('Over', []);
    const estimated = await addJob(app, manager, id, 'Estimated');
    expectOk(await estimate(manager, estimated, 30), 'estimate');
    const both = async () => [await leftOf(job), await leftOf(estimated), (await costOf(manager, estimated))[2]];
    const before = [[null, 'missing'], [30, null], 1500];
    expect(await both()).toEqual(before);
    expectOk(await patch(manager, 'psa_project', id, { status: 'completed' }), 'complete');
    expect(await both()).toEqual([[0, null], [0, null], 0]);
    expect(await estimate(manager, estimated, 5)).toMatchObject({ ok: false, code: 'RECORD_LOCKED', message: expect.stringContaining('completed, closed or cancelled') });
    expectOk(await patch(manager, 'psa_project', id, { status: 'active' }), 'open it again');
    expect(await both()).toEqual(before);
    for (const status of ['completed', 'closed']) expectOk(await patch(lead, 'psa_project', id, { status }), status);
    expect(await both()).toEqual([[0, null], [0, null], 0]);
  });

  test('says nothing once the project is cancelled', async () => {
    const { id, job } = await projectWith('Cancelled', [], { budget_hours: 30 });
    expect(await leftOf(job)).toEqual([30, 'not_estimated']);
    expectOk(await patch(manager, 'psa_project', id, { status: 'cancelled' }), 'cancel');
    expect([await leftOf(job), await costOf(manager, job)]).toEqual([[0, null], [0, 0, 0, false]]);
  });

  test('follows the project as it is now when it is restored', async () => {
    const { id, job } = await projectWith('Restored', [colleague], { budget_hours: 20 });
    let restore = await deleted('psa_project_job', job);
    expectOk(await patch(manager, 'psa_project', id, { project_manager: colleague.id }), 'hand over');
    await restore();
    expect(await read(lead, job)).toMatchObject({ hours_left: 20, estimate_mark: 'not_estimated', project_manager: colleague.id });
    restore = await deleted('psa_project_job', job);
    expectOk(await patch(lead, 'psa_project', id, { status: 'completed' }), 'complete');
    await restore();
    expect(await read(lead, job)).toMatchObject({ hours_left: 0, amount_left: 0, estimate_mark: null });
    expect(await costOf(finance, job)).toEqual([0, 0, 0, false]);
  });
});

test('the amount left is that of the bill rate, and nothing when the customer does not pay', async () => {
  const { id, job } = await projectWith('Amount', [], { budget_hours: 10.5 });
  const amount = async () => num((await read(manager, job)).amount_left);
  expect(await amount()).toBe(1575);
  expectOk(await patch(manager, 'psa_project_job', job, { bill_rate: 99.99 }), 'another price');
  expect(await amount()).toBe(1049.9); // 1,049.895
  expectOk(await manager.user.action('psa_project_job', 'make_not_billable', {}, job), 'not billable');
  expect(await amount()).toBe(0);
  expectOk(await manager.user.action('psa_project_job', 'make_billable', {}, job), 'billable');
  expectOk(await manager.user.action('psa_project', 'change_billing_type', { billing_type: 'non_billable' }, id), 'non-billable');
  expect(await amount()).toBe(0);
});

test('without approved hours the cost left is the usual cost, as it is now, and it is never zero for not known', async () => {
  const [ana] = team;
  const { id, job, card } = await projectWith('Usual cost', [ana], { budget_hours: 100 });
  const usual = async (cost_rate: number | null) => expectOk(await patch(finance, 'psa_rate_card', card, { cost_rate }), 'usual cost');
  expect(await costOf(manager, job)).toEqual([0, 0, 8000, true]);
  await usual(90);
  expect(await costOf(manager, job)).toEqual([0, 0, 9000, true]);
  await usual(null);
  expect(await costOf(manager, job)).toEqual([0, 0, null, false]);
  // Hours without a cost: what is known is not shown as the whole.
  const without = await submitted(ana, id, job, 10);
  expect(await costOf(manager, job)).toEqual([0, null, null, false]);
  await decide(without, 'approve');
  expect(await costOf(manager, job)).toEqual([null, 0, null, false]);
  await usual(50);
  expect(await costOf(manager, job)).toEqual([null, 0, null, false]);
  expectOk(await manager.user.action('psa_timesheet', 'send_back', { reason: 'Has no cost' }, without), 'send back');
  expect(await costOf(manager, job)).toEqual([0, 0, 5000, true]);
  expectOk(await ana.user.call('DELETE', `/data/psa_timesheet/${without}`), 'delete');
  const waiting = await submitted(ana, id, job, 10);
  expect(await costOf(finance, job)).toEqual([0, 500, 4500, true]);
  await usual(70);
  await decide(waiting, 'approve');
  // The 10 hours keep their 50, which is the average now.
  expect(await costOf(finance, job)).toEqual([500, 0, 4500, false]);
});

test('hours that go to another job count there', async () => {
  const [ana] = team;
  const { id, job } = await projectWith('Moved', [ana], { budget_hours: 50 });
  const other = await addJob(app, manager, id, 'The other', { budget_hours: 50 });
  await putOnJob(app, manager, id, ana, other);
  const entry = record(await ana.user.call('POST', '/data/psa_time_entry', { psa_project: id, psa_project_job: job, entry_date: nextWeek(), hours: 8 }), 'book');
  expectOk(await patch(ana, 'psa_time_entry', entry.id, { psa_project_job: other }), 'another job');
  expectOk(await patch(ana, 'psa_timesheet', entry.psa_timesheet, { status: 'submitted' }), 'submit');
  expect([await costOf(finance, job), await costOf(finance, other)]).toEqual([[0, 0, 4000, true], [0, 400, 2100, true]]);
  expect([await leftOf(job), await leftOf(other)]).toEqual([[50, 'not_estimated'], [42, 'not_estimated']]);
});

test('hours that are restored count with their cost on their job, also when that was deleted and restored meanwhile', async () => {
  const [ana] = team;
  const { id, job } = await projectWith('Brought back', [], { budget_hours: 10 });
  const row = await putOnJob(app, manager, id, ana, job);
  const entry = record(await ana.user.call('POST', '/data/psa_time_entry', { psa_project: id, psa_project_job: job, entry_date: nextWeek(), hours: 8 }), 'book');
  const entryBack = await deleted('psa_time_entry', entry.id);
  await deleted('psa_project_member', row);
  const jobBack = await deleted('psa_project_job', job);
  await jobBack();
  await putOnJob(app, manager, id, ana, job);
  await entryBack();
  expectOk(await patch(ana, 'psa_timesheet', entry.psa_timesheet, { status: 'submitted' }), 'submit');
  expect([await leftOf(job), await costOf(finance, job)]).toEqual([[2, 'not_estimated'], [0, 640, 160, true]]);
});

test('a project accountant says after how many days an estimate is old', async () => {
  const { id, job } = await projectWith('Sooner old', [team[0]]);
  expectOk(await estimate(manager, job, 50), 'estimate');
  await submitted(team[0], id, job, 5);
  const [{ id: settings }] = await app.database.query<Row>('select id from psa_settings');
  expectOk(await patch(finance, 'psa_settings', settings, { estimate_old_after: 3 }), 'three days');
  const marks = [];
  for (const days of [3, 4]) {
    await nightly(after(await today(), days));
    marks.push((await leftOf(job))[1]);
  }
  expectOk(await patch(finance, 'psa_settings', settings, { estimate_old_after: 14 }), 'as before');
  expect(marks).toEqual([null, 'out_of_date']);
});

test('the nightly run also visits projects that are unconfirmed or on hold, adds no line to the history of a job, and says so when one fails', async () => {
  const all: Row[] = [];
  for (const status of ['active', 'on_hold', 'draft']) {
    const one = await projectWith(`At night ${status}`, [team[0]]);
    expectOk(await estimate(manager, one.job, 50), 'estimate');
    await submitted(team[0], one.id, one.job, 5);
    if (status === 'on_hold') expectOk(await patch(manager, 'psa_project', one.id, { status }), status);
    // Hours are on it, so nobody makes it unconfirmed again in the app.
    if (status === 'draft') await app.database.query(`update psa_project set status = 'draft' where id = '${one.id}'`);
    all.push(one);
  }
  const lines = async () => (await app.database.query<Row>(`select count(*)::int as lines from sys_activity where record_id in (${all.map(({ job }) => `'${job}'`)})`))[0].lines;
  const before = await lines();
  await nightly(after(await today(), 1));
  await nightly(after(await today(), 2));
  expect(await lines()).toBe(before);

  await app.database.query(`
    create or replace function refuses_job() returns trigger language plpgsql as $$ begin
      if old.id = '${all[0].job}' then raise exception 'Refused by the database.'; end if;
      return new;
    end $$;
    create trigger refuses_job before update on psa_project_job for each row execute function refuses_job()`);
  const { runId } = expectOk(await app.owner.call('POST', '/automation/nightly_by_hand/trigger', {}), 'start').data;
  const answer = await app.owner.call('POST', `/automation/nightly_by_hand/runs/${runId}/resume`, { inputs: { day: after(await today(), 15) } });
  await app.database.query('drop trigger refuses_job on psa_project_job');
  expect(JSON.stringify(answer)).toContain('or the hours left of some jobs');
  expect(await Promise.all(all.map(async ({ job }) => (await leftOf(job))[1]))).toEqual([null, 'out_of_date', 'out_of_date']);
});

test('the list Estimates to Update holds the jobs of whoever manages the project now', async () => {
  const { id, job } = await projectWith('Handed over', [colleague]);
  // What the view asks for. That it shows the jobs is in test/browser/hours-left.spec.ts.
  const filter = ProjectJobViews.listViews!.estimates_to_update.filter as Row[];
  const listOf = async (person: Person) => (expectOk(await person.user.call('POST', '/data/psa_project_job/query', {
    where: { $and: filter.map(({ field, operator, value }) => ({ [field]: operator === 'in' ? { $in: value } : value === '{current_user_id}' ? person.id : value })) }, limit: 200,
  }), 'the list').data.records as Row[]).some((row) => row.id === job);
  expect([await listOf(manager), await listOf(colleague)]).toEqual([true, false]);
  expectOk(await patch(manager, 'psa_project', id, { project_manager: colleague.id }), 'hand over');
  expect([await listOf(manager), await listOf(colleague)]).toEqual([false, true]);
});
