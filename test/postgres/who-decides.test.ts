// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { afterAll, beforeAll, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp } from '../kit/app';
import { people, staffedProject, type Person } from '../kit/people';

/**
 * One rule for everything that can happen to hours on their way to an approval: whoever approved a timesheet is not its
 * person, did not create it and entered none of its hours. First each kind of step is done once on purpose. Then several people do whatever comes,
 * three at a time, one of them at most a decision: what is drawn there differs in each run, so a rare kind may find nothing that it can be done to.
 */
let app: RunningApp;
let everybody: Person[];
let admins: Person[];
let bosses: Person[];
const projects: string[] = [];
beforeAll(async () => {
  app = await startApp('objectstack.config.ts');
  const managers = await people(app, 2, 'psa_project_manager');
  const [lead] = await people(app, 1, 'psa_delivery_lead');
  const team = await people(app, 2, 'psa_team_member');
  const idOf = async (email: string) => (await app.database.query<{ id: string }>(`select id from sys_user where email = '${email}'`))[0].id;
  const [second] = await app.users(1, 'admin_full_access');
  admins = [{ user: app.owner, id: await idOf(app.owner.email) }, { user: second, id: await idOf(second.email) }];
  bosses = [...managers, lead, ...admins];
  everybody = [...bosses, ...team];
  for (const [at, manager] of managers.entries()) {
    projects.push((await staffedProject(app, manager, everybody.filter((one) => one !== manager), `Rule ${at}`)).id);
  }
});
afterAll(() => app?.stop());

const date = (day: number) => new Date(Date.UTC(2026, 2, day)).toISOString().slice(0, 10);
/** So many that some are open at any time; of each run its own. */
const weeksOf = (run: number) => Array.from({ length: 6 }, (_, at) => [date(2 + 7 * (at + 6 * run)), date(8 + 7 * (at + 6 * run))] as const);
const ROUNDS = 200;
const done: Record<string, number> = {};
/** What of `done` the steps on purpose were. */
const onPurpose: Record<string, number> = {};
/** Each approval that succeeded: the timesheet, and who approved it. */
const approved: [string, string][] = [];
const send = async (what: string, who: Person, method: string, path: string, body: object = {}): Promise<Answer> => {
  const answer = await who.user.call(method as 'POST', path, body);
  if (answer.ok) done[what] = (done[what] ?? 0) + 1;
  return answer;
};

test('each kind of step succeeds when whoever may do it does it', async () => {
  const [[project, other], [manager, second, lead], [admin], [person, colleague]] = [projects, bosses, admins, everybody.slice(-2)];
  const [[monday, sunday], [next]] = weeksOf(2);
  const tuesday = new Date(Date.parse(monday) + 86_400_000).toISOString().slice(0, 10);
  const must = async (...step: Parameters<typeof send>) => expectOk(await send(...step), step[0]).data;
  const sheetOf = async (entry: string) =>
    (await app.database.query<{ id: string }>(`select psa_timesheet as id from psa_time_entry where id = '${entry}'`))[0].id;
  const book = async (who: Person, on: string) => sheetOf((await must('book', who, 'POST', '/data/psa_time_entry', { psa_project: on, entry_date: monday, hours: 1 })).id);
  const add = async (who: Person, sheet: string, on: string, day: string): Promise<string> =>
    (await must('add', who, 'POST', '/data/psa_time_entry', { psa_timesheet: sheet, psa_project: on, entry_date: day, hours: 2 })).id;
  const decide = async (what: 'approve' | 'reject', who: Person, whose: Person, sheet: string) => {
    await must('submit', whose, 'PATCH', `/data/psa_timesheet/${sheet}`, { status: 'submitted' });
    const [request] = await app.database.query<{ id: string }>(`select id from sys_approval_request where record_id = '${sheet}' and status = 'pending'`);
    await must(what, who, 'POST', `/approvals/requests/${request.id}/${what}`, { comment: 'test' });
  };

  const moved = async () => {
    const sheet = await book(person, project);
    const line = await add(person, sheet, project, tuesday);
    await must('move to a week', person, 'PATCH', `/data/psa_time_entry/${line}`, { psa_project: project, entry_date: next });
    expect(await sheetOf(line)).not.toBe(sheet);
    await must('move to a timesheet', person, 'PATCH', `/data/psa_time_entry/${line}`, { psa_timesheet: sheet, psa_project: project, entry_date: tuesday });
    expect(await sheetOf(line)).toBe(sheet);
    await decide('approve', manager, person, sheet);
    approved.push([sheet, manager.id]);
  };
  const handedOver = async () => {
    await decide('reject', second, person, await book(person, other));
    await must('hand over', lead, 'PATCH', `/data/psa_project/${other}`, { project_manager: manager.id });
  };
  const forSomebody = async () => {
    const week = { psa_project: project, owner_id: manager.id, period_start: monday, period_end: sunday };
    const { id: sheet } = await must('create for somebody', admin, 'POST', '/data/psa_timesheet', week);
    await must('change the person', admin, 'PATCH', `/data/psa_timesheet/${sheet}`, { owner_id: colleague.id });
    await add(admin, sheet, project, monday); // stays, since a timesheet goes with its last entry
    const line = await add(admin, sheet, project, tuesday);
    const { recycleBinEntryId } = await must('delete an entry', admin, 'DELETE', `/data/psa_time_entry/${line}`);
    await must('restore', admin, 'POST', `/data/psa_time_entry/recycle-bin/${recycleBinEntryId}/restore`);
    expect(await sheetOf(line)).toBe(sheet);
  };
  await Promise.all([moved(), handedOver(), forSomebody()]);
  Object.assign(onPurpose, done);
});

test.each([11, 12])('whoever approved a timesheet entered none of its hours, whatever came before (%i)', { timeout: 240_000 }, async (seed) => {
  const WEEKS = weeksOf(seed - 11);
  let state = seed;
  const random = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
  const any = <T>(of: readonly T[]): T => of[Math.floor(random() * of.length)];
  const person = (id: string) => everybody.find((one) => one.id === id)!;
  const bins: [string, string][] = [];
  type Sheet = { id: string; owner_id: string; entered_by: string; psa_project: string; period_start: string; status: string };
  const step = (sheets: Sheet[], entries: { id: string; psa_timesheet: string }[], requests: { id: string; record_id: string }[], decides: boolean): (() => Promise<unknown>) => {
    const [project, day, boss, admin, other] = [any(projects), any(WEEKS)[0], any(bosses), any(admins), any(everybody)];
    const [sheet, target, entry, request, bin] = [any(sheets), any(sheets), any(entries), any(requests), any(bins)];
    const open = any(sheets.filter((one) => one.status === 'draft')) ?? sheet;
    // Mostly somebody who may, else anybody.
    const theirs = (one: Sheet) => (random() < 0.8 ? person(any([one.owner_id, one.entered_by])) : undefined) ?? other;
    const from = entry && sheets.find((one) => one.id === entry.psa_timesheet);
    // Mostly where it might go: an open one that the same user created.
    const beside = from && sheets.filter((one) => one.id !== from.id && one.status === 'draft' && one.entered_by === from.entered_by);
    const to = (random() < 0.8 && beside?.length ? any(beside) : undefined) ?? target;
    const ways: [number, () => Promise<unknown>][] = [
      [3, () => send('book', other, 'POST', '/data/psa_time_entry', { psa_project: project, entry_date: day, hours: 1 })],
      [3, () => send('create for somebody', admin, 'POST', '/data/psa_timesheet', { psa_project: project, owner_id: other.id, period_start: day, period_end: WEEKS.find(([start]) => start === day)![1] })],
      [1, () => send('hand over', everybody[2], 'PATCH', `/data/psa_project/${project}`, { project_manager: any(bosses).id })],
    ];
    if (sheet) {
      const line = { psa_timesheet: open.id, psa_project: open.psa_project, entry_date: open.period_start, hours: 2 };
      const by = theirs(sheet);
      ways.push(
        [4, () => send('add', theirs(open), 'POST', '/data/psa_time_entry', line)],
        [4, () => send('change the person', by, 'PATCH', `/data/psa_timesheet/${sheet.id}`, { owner_id: other.id })],
        [1, async () => {
          const answer = await send('delete a timesheet', by, 'DELETE', `/data/psa_timesheet/${sheet.id}`);
          if (answer.ok) bins.push(['psa_timesheet', answer.data.recycleBinEntryId]);
        }],
        [4, () => send('submit', person(open.owner_id) ?? other, 'PATCH', `/data/psa_timesheet/${open.id}`, { status: 'submitted' })],
        [2, () => send('open again', person(sheet.owner_id) ?? other, 'PATCH', `/data/psa_timesheet/${sheet.id}`, { status: 'draft' })],
      );
      // An approved timesheet takes the same status once more, and nobody decided anything.
      if (decides && sheet.status !== 'approved') ways.push(
        [1, async () => {
          if ((await send('approve without a request', admin, 'PATCH', `/data/psa_timesheet/${sheet.id}`, { status: 'approved' })).ok) approved.push([sheet.id, admin.id]);
        }],
      );
    }
    if (entry && from) {
      const by = theirs(from);
      ways.push(
        [10, () => send('move to a timesheet', by, 'PATCH', `/data/psa_time_entry/${entry.id}`, { psa_timesheet: to.id, psa_project: to.psa_project, entry_date: to.period_start })],
        [3, () => send('move to a week', by, 'PATCH', `/data/psa_time_entry/${entry.id}`, { psa_project: project, entry_date: day })],
        [3, async () => {
          const answer = await send('delete an entry', by, 'DELETE', `/data/psa_time_entry/${entry.id}`);
          if (answer.ok) bins.push(['psa_time_entry', answer.data.recycleBinEntryId]);
        }],
      );
    }
    if (bin) ways.push([4, () => send('restore', admin, 'POST', `/data/${bin[0]}/recycle-bin/${bin[1]}/restore`)]);
    if (request && decides) {
      ways.push(
        [12, async () => {
          if ((await send('approve', boss, 'POST', `/approvals/requests/${request.id}/approve`, { comment: 'test' })).ok) approved.push([request.record_id, boss.id]);
        }],
        [3, () => send('reject', boss, 'POST', `/approvals/requests/${request.id}/reject`, { comment: 'test' })],
        [2, () => send('reassign', boss, 'POST', `/approvals/requests/${request.id}/reassign`, { to: other.id })],
      );
    }
    let at = random() * ways.reduce((sum, [weight]) => sum + weight, 0);
    return ways.find(([weight]) => (at -= weight) < 0)![1];
  };
  for (let round = 0; round < ROUNDS; round++) {
    const [sheets, entries, requests] = await Promise.all([
      app.database.query<Sheet>('select id, owner_id, entered_by, psa_project, period_start::text, status from psa_timesheet order by id'),
      app.database.query<{ id: string; psa_timesheet: string }>(`select e.id, e.psa_timesheet from psa_time_entry e join psa_timesheet t on t.id = e.psa_timesheet where t.status in ('draft', 'rejected') order by e.id`),
      app.database.query<{ id: string; record_id: string }>(`select id, record_id from sys_approval_request where status = 'pending' order by id`),
    ]);
    await Promise.all([0, 1, 2].map((at) => step(sheets, entries, requests, at === 0)()));
  }
  const hours = await app.database.query<{ id: string; sheet: string; created_by: string; owner_id: string; entered_by: string }>(
    'select e.id, t.id as sheet, e.created_by, t.owner_id, t.entered_by from psa_time_entry e left join psa_timesheet t on t.id = e.psa_timesheet',
  );
  // Whoever entered hours is always one of the two that the approval leaves out.
  expect(hours.filter((one) => ![one.owner_id, one.entered_by].includes(one.created_by)), JSON.stringify(done)).toEqual([]);
  for (const [sheet, by] of approved) {
    const [row] = await app.database.query<{ owner_id: string; entered_by: string }>(`select owner_id, entered_by from psa_timesheet where id = '${sheet}'`);
    if (!row) continue; // deleted since, which the app allows only without hours
    expect([row.owner_id, row.entered_by, ...hours.filter((one) => one.sheet === sheet).map((one) => one.created_by)], sheet).not.toContain(by);
  }
});

test('that is a proof, for every kind of step was really taken', () => {
  for (const what of ['book', 'add', 'create for somebody', 'change the person', 'move to a timesheet', 'move to a week', 'delete an entry', 'restore', 'submit', 'reject', 'approve', 'hand over']) {
    expect(done[what] ?? 0, `${what} ${JSON.stringify(done)}`).toBeGreaterThan(0);
  }
  // Of these a dozen or more succeed among the random ones, so none at all is no chance: without them the random ones would prove nothing.
  for (const what of ['book', 'add', 'create for somebody', 'change the person', 'move to a week', 'delete an entry', 'submit', 'approve', 'hand over']) {
    expect((done[what] ?? 0) - (onPurpose[what] ?? 0), `${what}, at random ${JSON.stringify({ done, onPurpose })}`).toBeGreaterThan(0);
  }
});
