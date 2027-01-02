// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { afterAll, beforeAll, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp } from '../kit/app';
import { inPeople, people, staffedProject, type Person } from '../kit/people';

/** What the page My Week needs beside its rows (*Screens* in docs/phases/02/design.md): *Submit Week*, and the week that an entry names. Its look is in `test/browser/my-week.spec.ts`. */
type Row = Record<string, any>;
const ENTRIES = '/data/psa_time_entry';
const plus = (day: string, by: number) => new Date(Date.parse(day) + by * 86_400_000).toISOString().slice(0, 10);
const TODAY = new Date().toISOString().slice(0, 10);
const THIS = plus(TODAY, -((new Date(TODAY).getUTCDay() + 6) % 7));
const LAST = plus(THIS, -7);

let app: RunningApp;
let manager: Person;
let lead: Person;
beforeAll(async () => {
  app = await startApp('objectstack.config.ts', { settings: { OS_AUTOMATION_SCHEDULED_WORK_ENABLED: 'false' } });
  [manager] = await people(app, 1, 'psa_project_manager');
  [lead] = await people(app, 1, 'psa_delivery_lead');
});
afterAll(() => app?.stop());

const query = (sql: string) => app.database.query<Row>(sql);
const member = async () => (await people(app, 1, 'psa_team_member'))[0];
const book = async ({ user }: Person, project: string, day: string, hours = 8): Promise<string> => {
  const { data } = expectOk(await user.call('POST', ENTRIES, { psa_project: project, entry_date: day, hours }), 'book');
  return (data.record ?? data).id;
};
const weekOf = async (person: Person, monday = LAST): Promise<string | undefined> => (await query(`select id from psa_person_week where person = '${person.id}' and week_start::date = '${monday}'`))[0]?.id;
const named = async (entry: string): Promise<string | null> => (await query(`select psa_person_week as week from psa_time_entry where id = '${entry}'`))[0].week;
const statesOf = async (person: Person) => (await query(`select p.name, t.status from psa_timesheet t join psa_project p on p.id = t.psa_project where t.owner_id = '${person.id}' order by p.name`)).map((one) => [one.name, one.status]);
/** Presses *Submit Week*, as the page does. */
const submitWeek = ({ user }: Person, week: string) => user.call('POST', '/automation/submit_week/trigger', { recordId: week, objectName: 'psa_person_week' });
const outcome = (answer: Answer) => {
  const { submitted = [], refused = [] } = expectOk(answer, 'submit the week').data.output;
  return [submitted.map((one: Row) => one.project.split(' · ')[0]).sort(), refused.map((one: Row) => [one.project.split(' · ')[0], one.reason])];
};
const lock = async (project: string, time_entry_locked: boolean) => expectOk(await manager.user.call('PATCH', `/data/psa_project/${project}`, { time_entry_locked }), 'lock');

test('Submit Week submits what it can, names each refused timesheet with its reason, and leaves other weeks alone', async () => {
  const anna = await member();
  const projects: Row[] = [];
  for (const name of ['Alpha', 'Beta', 'Gamma']) projects.push(await staffedProject(app, manager, [anna], name));
  for (const { id } of projects) await book(anna, id, LAST, 4);
  await book(anna, projects[0].id, THIS, 4);
  await lock(projects[1].id, true);
  const week = (await weekOf(anna))!;
  expect(outcome(await submitWeek(anna, week))).toEqual([['Alpha', 'Gamma'], [['Beta', expect.stringContaining('Beta is locked, so this timesheet cannot be submitted. Keep it as a draft')]]]);
  const stands = [['Alpha', 'draft'], ['Alpha', 'submitted'], ['Beta', 'draft'], ['Gamma', 'submitted']];
  expect((await statesOf(anna)).sort()).toEqual(stands);

  // Two windows: the second one finds nothing left but what is refused again.
  await lock(projects[1].id, false);
  const both = (await Promise.all([submitWeek(anna, week), submitWeek(anna, week)])).map(outcome);
  expect(both.flatMap(([submitted]) => submitted)).toContain('Beta');
  expect((await statesOf(anna)).filter(([name]) => name === 'Beta')).toEqual([['Beta', 'submitted']]);
  expect(await query(`select r.id from sys_approval_request r join psa_timesheet t on t.id = r.record_id where t.owner_id = '${anna.id}' and t.psa_project = '${projects[1].id}' and r.status = 'pending'`)).toHaveLength(1);
});

test('a rejected timesheet is submitted again as it is, without going to Draft first, and keeps its reason while it is refused', async () => {
  const bea = await member();
  const project = await staffedProject(app, manager, [bea], 'Came back');
  const entry = await book(bea, project.id, LAST, 4);
  const week = (await weekOf(bea))!;
  expect(outcome(await submitWeek(bea, week))).toEqual([['Came back'], []]);
  const [{ id }] = await query(`select r.id from sys_approval_request r join psa_timesheet t on t.id = r.record_id where t.owner_id = '${bea.id}' and r.status = 'pending'`);
  expectOk(await manager.user.call('POST', `/approvals/requests/${id}/reject`, { comment: 'Six hours' }), 'reject');
  const row = async () => (await query(`select status, reason, total::float from psa_week_row where owner_id = '${bea.id}' and week_start::date = '${LAST}'`))[0];
  await expect.poll(async () => (await row()).status, { timeout: 20_000 }).toBe('rejected');
  await lock(project.id, true);
  expect(outcome(await submitWeek(bea, week))).toEqual([[], [['Came back', expect.stringContaining('Came back is locked, so this timesheet cannot be submitted.')]]]);
  expect(await row()).toEqual({ status: 'rejected', reason: 'Six hours', total: 4 });
  await lock(project.id, false);
  expectOk(await bea.user.call('PATCH', `${ENTRIES}/${entry}`, { hours: 6 }), 'put right');
  expect(outcome(await submitWeek(bea, week))).toEqual([['Came back'], []]);
  expect(await row()).toEqual({ status: 'submitted', reason: null, total: 6 });
});

test('a timesheet without hours is refused with its sentence, and a week without any timesheet with one too', async () => {
  const flo = await member();
  const project = await staffedProject(app, manager, [flo], 'Empty');
  expectOk(await flo.user.action('psa_person_week', 'my_week', {}), 'My Week');
  const week = (await weekOf(flo))!;
  expect(expectOk(await submitWeek(flo, week), 'submit nothing').data.output).toEqual({ nothing: [{ reason: 'There is nothing left to submit in this week. If hours are missing, save them first.' }] });
  await flo.user.create('psa_timesheet', { psa_project: project.id, period_start: LAST });
  expect(outcome(await submitWeek(flo, week))).toEqual([[], [['Empty', expect.stringContaining('There are no hours on this timesheet, so there is nothing to approve.')]]]);
});

test('nobody submits the week of somebody else', async () => {
  const [cem, other] = [await member(), await member()];
  const project = await staffedProject(app, manager, [cem, other], 'Their own');
  await book(cem, project.id, LAST, 4);
  const week = (await weekOf(cem))!;
  await book(other, project.id, LAST, 4);
  for (const who of [other, manager, lead]) {
    const answer = await submitWeek(who, week);
    if (answer.ok) expect(answer.data.output?.submitted ?? [], 'submitted').toEqual([]);
    for (const one of [cem, other]) expect(await statesOf(one)).toEqual([['Their own', 'draft']]);
  }
  // Two people on one project in one week: the answer names only what belongs to the week.
  expect(outcome(await submitWeek(other, (await weekOf(other))!))).toEqual([['Their own'], []]);
  expect(await statesOf(cem)).toEqual([['Their own', 'draft']]);
  // A project director reads the timesheets of everybody, and is told of their own alone.
  const own = await staffedProject(app, manager, [lead], 'Of the director');
  await book(lead, own.id, LAST, 4);
  expect(outcome(await submitWeek(lead, (await weekOf(lead))!))).toEqual([['Of the director'], []]);
});

test('an entry names the week of its person and day, also when it makes that week or moves', async () => {
  const dan = await member();
  const project = await staffedProject(app, manager, [dan], 'Names');
  const entry = await book(dan, project.id, LAST, 4);
  expect(await named(entry)).toBe(await weekOf(dan));
  // Long ago, where no week is yet: these hours make it.
  const old = plus(LAST, -70);
  expect(await weekOf(dan, old)).toBeUndefined();
  const before = await book(dan, project.id, plus(old, 2), 4);
  expect(await weekOf(dan, old)).toBeDefined();
  expect(await named(before)).toBe(await weekOf(dan, old));
  const older = plus(LAST, -77);
  expectOk(await dan.user.call('PATCH', `${ENTRIES}/${before}`, { entry_date: older }), 'move');
  expect(await named(before)).toBe(await weekOf(dan, older));
  expectOk(await dan.user.call('PATCH', `${ENTRIES}/${before}`, { entry_date: LAST === plus(older, 77) ? plus(LAST, 1) : LAST }), 'move to a week that is there');
  expect(await named(before)).toBe(await weekOf(dan));
  // One that names none yet moves into a week that is there: the new week counts, and not the one it left.
  await query(`update psa_time_entry set psa_person_week = null where id = '${before}'`);
  expectOk(await dan.user.call('PATCH', `${ENTRIES}/${before}`, { entry_date: THIS }), 'move without a name');
  expect(await named(before)).toBe(await weekOf(dan, THIS));
  expectOk(await dan.user.call('PATCH', `${ENTRIES}/${before}`, { entry_date: plus(LAST, 2) }), 'and back');
  // Nobody says it themselves.
  const week = await weekOf(dan, THIS);
  await dan.user.call('PATCH', `${ENTRIES}/${before}`, { psa_person_week: week });
  expect(await named(before)).toBe(await weekOf(dan));
  // Hours from before the app was updated get it when My Week is opened, also where no night comes.
  await query(`update psa_time_entry set psa_person_week = null where id = '${entry}'`);
  expectOk(await dan.user.action('psa_person_week', 'my_week', {}), 'My Week');
  expect(await named(entry)).toBe(await weekOf(dan));
});

test('the first My Week of somebody makes their weeks, and the hours that are there name them', async () => {
  const gus = await member();
  const project = await staffedProject(app, manager, [gus], 'Before the update');
  const entry = await book(gus, project.id, LAST, 4);
  // As it is for somebody whose hours are older than their weeks.
  await query(`update psa_time_entry set psa_person_week = null where id = '${entry}'`);
  await query(`delete from psa_week_row where owner_id = '${gus.id}'`);
  await query(`delete from psa_person_week where person = '${gus.id}'`);
  expectOk(await gus.user.action('psa_person_week', 'my_week', {}), 'My Week');
  expect(await named(entry)).toBe(await weekOf(gus));
  expect(await weekOf(gus)).toBeDefined();
});

test('the hours a week of People stand on each row, for its person', async () => {
  const eve = await member();
  await inPeople(app, eve, { weekly_hours: 32 });
  await staffedProject(app, manager, [eve], 'Agreed');
  expectOk(await eve.user.action('psa_person_week', 'my_week', {}), 'My Week');
  const agreed = async () => (await eve.user.call('POST', '/data/psa_week_row/query', { where: { week_start: THIS } })).data.records.map((one: Row) => Number(one.weekly_hours));
  expect(await agreed()).toEqual([32]);
  expectOk(await lead.user.call('PATCH', `/data/psa_person/${(await query(`select id from psa_person where "user" = '${eve.id}'`))[0].id}`, { weekly_hours: 20 }), 'less');
  expectOk(await eve.user.action('psa_person_week', 'my_week', {}), 'My Week');
  expect(await agreed()).toEqual([20]);
  const [{ id: row }] = await query(`select id from psa_week_row where owner_id = '${eve.id}' and week_start::date = '${THIS}'`);
  await eve.user.call('PATCH', `/data/psa_week_row/${row}`, { weekly_hours: 60 });
  expect(await agreed()).toEqual([20]);
  expect((await manager.user.call('POST', '/data/psa_week_row/query', { where: { owner_id: eve.id } })).data.records).toEqual([]);
});
