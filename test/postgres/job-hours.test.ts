// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { afterAll, beforeAll, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp } from '../kit/app';
import { addJob, people, putOnJob, staffedProject, type Person } from '../kit/people';
import { daysOfEachTest } from '../kit/days';

/**
 * The hours and amounts of a job, by the state of the timesheet (*Words* and rule 4 of docs/phases/02/design.md). An hour is billed at 100.
 * Every number is worked out by hand.
 */
type Row = Record<string, any>;
let app: RunningApp;
let manager: Person;
let finance: Person;
let outsider: Person; // a project manager who is not on these projects
let team: Person[];
beforeAll(async () => {
  app = await startApp('objectstack.config.ts');
  [manager, outsider] = await people(app, 2, 'psa_project_manager');
  [finance] = await people(app, 1, 'psa_finance');
  team = await people(app, 6, 'psa_team_member');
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
const submit = async (person: Person, sheet: string) => expectOk(await patch(person, 'psa_timesheet', sheet, { status: 'submitted' }), 'submit');
const decide = async (sheet: string, action: 'approve' | 'reject') => {
  const [{ id }] = await app.database.query<Row>(`select id from sys_approval_request where status = 'pending' and record_id = '${sheet}'`);
  return manager.user.call('POST', `/approvals/requests/${id}/${action}`, { comment: 'ok' });
};
const sendBack = (sheet: string) => manager.user.action('psa_timesheet', 'send_back', { reason: 'One is missing' }, sheet);
const read = async (person: Person, job: string) => recordOf(expectOk(await person.user.call('GET', `/data/psa_project_job/${job}`), 'read the job'));
/** Approved, submitted and not submitted hours as the manager reads them, and that together they are all hours of the job. */
const hoursOf = async (job: string) => {
  const { approved_hours, submitted_hours, not_submitted_hours } = await read(manager, job);
  const three = [approved_hours, submitted_hours, not_submitted_hours].map(Number);
  const [{ all }] = await app.database.query<Row>(`select coalesce(sum(hours), 0)::float as all from psa_time_entry where psa_project_job = '${job}'`);
  expect(three.reduce((sum, one) => sum + one, 0), 'together they are all hours').toBe(all);
  return three;
};
const amountsOf = async (job: string) => {
  const { approved_amount, submitted_amount } = await read(manager, job);
  return [approved_amount, submitted_amount].map(Number);
};

test('each hour of a job is approved, submitted or not submitted, whatever becomes of it', async () => {
  const [one, other] = team;
  const { id: project, job } = await staffedProject(app, manager, [one, other], 'By state');
  const second = await addJob(app, manager, project, 'Another job');
  await putOnJob(app, manager, project, one, second);
  expect(await hoursOf(job)).toEqual([0, 0, 0]);

  const first = await book(one, project, dated('2026-03-03'), 2.5, { psa_project_job: job });
  await book(one, project, dated('2026-03-04'), 4, { psa_project_job: job, not_billable: true });
  const theirs = await book(other, project, dated('2026-03-03'), 8);
  expect(await hoursOf(job)).toEqual([0, 0, 14.5]);
  expect(await amountsOf(job)).toEqual([0, 0]);

  await submit(one, first.sheet);
  expect(await hoursOf(job)).toEqual([0, 6.5, 8]);
  expect(await amountsOf(job)).toEqual([0, 250]); // not the 4 hours that are marked Not Billable

  expectOk(await decide(first.sheet, 'reject'), 'reject');
  expect(await hoursOf(job)).toEqual([0, 0, 14.5]);
  expect(await amountsOf(job)).toEqual([0, 0]);

  expectOk(await patch(one, 'psa_timesheet', first.sheet, { status: 'draft' }), 'back to draft');
  expect(await hoursOf(job)).toEqual([0, 0, 14.5]);
  await submit(one, first.sheet);
  expectOk(await decide(first.sheet, 'approve'), 'approve');
  await submit(other, theirs.sheet);
  expect(await hoursOf(job)).toEqual([6.5, 8, 0]);
  expect(await amountsOf(job)).toEqual([250, 800]);

  expectOk(await sendBack(first.sheet), 'send back');
  expect(await hoursOf(job)).toEqual([0, 8, 6.5]);
  expect(await amountsOf(job)).toEqual([0, 800]);

  expectOk(await patch(one, 'psa_time_entry', first.id, { hours: 3 }), 'another number');
  expect(await hoursOf(job)).toEqual([0, 8, 7]);
  expectOk(await patch(one, 'psa_time_entry', first.id, { psa_project_job: second }), 'another job');
  expect([await hoursOf(job), await hoursOf(second)]).toEqual([[0, 8, 4], [0, 0, 3]]);
  await submit(one, first.sheet);
  expect([await hoursOf(job), await hoursOf(second)]).toEqual([[0, 12, 0], [0, 3, 0]]);
  expect([await amountsOf(job), await amountsOf(second)]).toEqual([[0, 800], [0, 300]]);

  expectOk(await decide(first.sheet, 'reject'), 'reject');
  expectOk(await patch(one, 'psa_timesheet', first.sheet, { status: 'draft' }), 'back to draft');
  expectOk(await one.user.call('DELETE', `/data/psa_time_entry/${first.id}`), 'delete');
  expect([await hoursOf(job), await hoursOf(second)]).toEqual([[0, 8, 4], [0, 0, 0]]);
  expectOk(await one.user.call('DELETE', `/data/psa_timesheet/${first.sheet}`), 'delete the week');
  expect(await hoursOf(job)).toEqual([0, 8, 0]);
});

test('a team member reads the hours of a job and no amount, and nobody writes any of them', async () => {
  const [one] = team;
  const { id: project, job } = await staffedProject(app, manager, [one], 'Read by the team');
  const { sheet } = await book(one, project, dated('2026-03-03'), 5);
  await submit(one, sheet);
  const mine = await read(one, job);
  expect([mine.approved_hours, mine.submitted_hours, mine.not_submitted_hours].map(Number)).toEqual([0, 5, 0]);
  for (const field of ['approved_amount', 'submitted_amount', 'approved_at_price', 'approved_when_billable', 'submitted_at_price']) expect(mine).not.toHaveProperty(field);
  await patch(manager, 'psa_project_job', job, { approved_hours: 99, submitted_hours: 99, not_submitted_hours: 99, submitted_at_price: 99, submitted_amount: 99 });
  expect([await hoursOf(job), await amountsOf(job)]).toEqual([[0, 5, 0], [0, 500]]);
});

test('six weeks are approved, rejected and sent back at the same moment, while hours are booked: each counts once, in one state', async () => {
  const { id: project, job } = await staffedProject(app, manager, team, 'At the same moment');
  const weeks: string[] = [];
  for (const person of team) {
    const { sheet } = await book(person, project, dated('2026-03-03'), 3);
    await submit(person, sheet);
    weeks.push(sheet);
  }
  const all = async (answers: Promise<Answer>[], what: string) => (await Promise.all(answers)).forEach((answer) => expectOk(answer, what));
  expect(await hoursOf(job)).toEqual([0, 18, 0]);
  await all(weeks.map((sheet) => decide(sheet, 'approve')), 'approve');
  expect([await hoursOf(job), await amountsOf(job)]).toEqual([[18, 0, 0], [1800, 0]]);

  await all([
    ...weeks.slice(0, 3).map(sendBack),
    ...team.map((person) => person.user.call('POST', '/data/psa_time_entry', { psa_project: project, entry_date: dated('2026-03-10'), hours: 2 })),
  ], 'send back, and book');
  expect([await hoursOf(job), await amountsOf(job)]).toEqual([[9, 0, 21], [900, 0]]);

  for (const at of [0, 1, 2]) await submit(team[at], weeks[at]);
  await all([
    ...weeks.slice(0, 2).map((sheet) => decide(sheet, 'reject')), decide(weeks[2], 'approve'), ...weeks.slice(3).map(sendBack),
    patch(manager, 'psa_project_job', job, { is_billable: false }),
  ], 'reject, approve and send back');
  expect([await hoursOf(job), await amountsOf(job)]).toEqual([[3, 0, 27], [0, 0]]);
});

test('the buttons change Billable and the billing type, for whoever may edit the project and for nobody else', async () => {
  const [one] = team;
  const { id: project, job } = await staffedProject(app, manager, [one], 'With the buttons');
  await submit(one, (await book(one, project, dated('2026-03-03'), 2)).sheet);
  const now = async () => {
    const [{ is_billable, billing_type }] = await app.database.query<Row>(
      `select j.is_billable, p.billing_type from psa_project_job j join psa_project p on p.id = j.psa_project where j.id = '${job}'`);
    return [is_billable, billing_type, (await amountsOf(job))[1]];
  };
  for (const person of [one, finance, outsider]) {
    expect((await person.user.action('psa_project_job', 'make_not_billable', {}, job)).ok).toBe(false);
    expect((await person.user.action('psa_project', 'change_billing_type', { billing_type: 'non_billable' }, project)).ok).toBe(false);
  }
  expect(await now()).toEqual([true, 'time_and_materials', 200]);
  expectOk(await manager.user.action('psa_project_job', 'make_not_billable', {}, job), 'not billable');
  expect(await now()).toEqual([false, 'time_and_materials', 0]);
  expectOk(await manager.user.action('psa_project_job', 'make_billable', {}, job), 'billable');
  expect(await now()).toEqual([true, 'time_and_materials', 200]);
  expectOk(await manager.user.action('psa_project', 'change_billing_type', { billing_type: 'fixed_fee' }, project), 'fixed fee');
  expect(await now()).toEqual([true, 'fixed_fee', 200]);
  expectOk(await manager.user.action('psa_project', 'change_billing_type', { billing_type: 'non_billable' }, project), 'non-billable');
  expect(await now()).toEqual([true, 'non_billable', 0]);
  // Without a billing type neither amount counts, of hours that are approved and of hours that wait.
  const approved = await book(one, project, dated('2026-03-10'), 3);
  await submit(one, approved.sheet);
  expectOk(await decide(approved.sheet, 'approve'), 'approve');
  for (const [values, amounts] of [[{ billing_type: 'fixed_fee' }, [300, 200]], [{ kind: 'internal', billing_type: null }, [0, 0]]] as const) {
    expectOk(await patch(manager, 'psa_project', project, values), JSON.stringify(values));
    expect(await amountsOf(job), JSON.stringify(values)).toEqual(amounts);
  }
});
