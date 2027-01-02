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
  const days = ['2026-03-03', '2026-03-04', '2026-03-10'].map((day) => dated(day));
  const entries = [await book(ana, project, days[0], 2), await book(ben, project, days[1], 7.5), await book(ana, project, days[2], 1.25), await book(ben, project, days[2], 3)];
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
  const all = `${days[0]} (2), ${days[1]} (7.5), ${days[2]} (4.25)`;
  expect(await asked({})).toBe(`Nothing is changed yet. 13.75 hours will take the right price: ${all}. Enter 13.75 under Hours to Change to go on.`);
  expect(await asked({ hours: 13 })).toBe(`Nothing is changed. It is 13.75 hours that will take the right price: ${all}. Enter 13.75 under Hours to Change to go on.`);
  expect(await asked({ from_day: days[1] })).toContain(`11.75 hours will take the right price: ${days[1]} (7.5), ${days[2]} (4.25).`);
  expect(await before()).toEqual([15, 15, 15, 15, 15, 20]);
  expect([(await jobOf(job))[0], await changesOf(job)]).toEqual([15, []]);

  expect(await corrected(job, 11.75, { from_day: days[1] })).toMatchObject({ data: { outcome: 'done', entries: 3, hours: 11.75, left: 0 } });
  expect(await before()).toEqual([15, 150, 150, 150, 15, 20]);
  expect((await changesOf(job)).map(({ from_day, entries, hours }) => [String(from_day).slice(0, 10), Number(entries), Number(hours)])).toEqual([[days[1], 3, 11.75]]);
});
