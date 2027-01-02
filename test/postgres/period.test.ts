// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp } from '../kit/app';
import { people, staffedProject, type Person } from '../kit/people';

/** A timesheet keeps its hours inside its period. The tests share two projects, and each takes weeks of its own. */
let app: RunningApp;
let team: Person[];
let admin: Person;
let project: string;
let elsewhere: string;
beforeAll(async () => {
  app = await startApp('objectstack.config.ts');
  const [manager] = await people(app, 1, 'psa_project_manager');
  team = await people(app, 6, 'psa_team_member');
  const [{ id }] = await app.database.query<{ id: string }>(`select id from sys_user where email = '${app.owner.email}'`);
  admin = { user: app.owner, id };
  project = (await staffedProject(app, manager, team, 'Here')).id;
  elsewhere = (await staffedProject(app, manager, team, 'There')).id;
});
afterAll(() => app?.stop());

const record = (answer: Answer, doing: string) => {
  const { data } = expectOk(answer, doing);
  return data.record ?? data;
};
const SHEETS = '/data/psa_timesheet';
const ENTRIES = '/data/psa_time_entry';
/** The day that is `days` after a Monday. */
const plus = (monday: string, days: number) => new Date(Date.parse(monday) + days * 86_400_000).toISOString().slice(0, 10);
const add = (person: Person, sheet: string, day: string, hours = 2) => person.user.call('POST', ENTRIES, { psa_timesheet: sheet, psa_project: project, entry_date: day, hours });
const patchSheet = (person: Person, sheet: string, values: object) => person.user.call('PATCH', `${SHEETS}/${sheet}`, values);
/** A timesheet from Monday to Sunday with hours on these days of the week, Monday being 0. */
const weekOf = async (person: Person, monday: string, days: number[], by = person) => {
  const { id } = record(await by.user.call('POST', SHEETS, { owner_id: person.id, psa_project: project, period_start: monday, period_end: plus(monday, 6) }), 'create');
  for (const day of days) expectOk(await add(by, id, plus(monday, day)), 'add');
  return id as string;
};
const stored = async (sheet: string) => ({
  sheet: await app.database.query(`select psa_project, period_start::text, period_end::text, total_hours::float from psa_timesheet where id = '${sheet}'`),
  days: (await app.database.query<{ day: string }>(`select entry_date::text as day from psa_time_entry where psa_timesheet = '${sheet}' order by entry_date`)).map((one) => one.day),
});
const LEFT_OUT = (day: string, from: string, to: string) => [400, 'VALIDATION_FAILED',
  `This timesheet has hours on ${day}, which is outside the new period (${from} – ${to}). Move or delete those hours first, or choose a period that includes them.`];
const said = (answer: Answer) => [answer.status, answer.code, answer.message];

describe('a period that leaves out hours of the timesheet is refused', () => {
  test('with the first day that would fall out, whether its start or its end changes, or both', async () => {
    const monday = '2025-02-03';
    // Entered last day first, so that the first day is not merely the first that was entered.
    const sheet = await weekOf(team[0], monday, [4, 3, 1]);
    const before = await stored(sheet);
    for (const [start, end, first] of [[0, 2, 3], [2, 6, 1], [4, 6, 1], [2, 3, 1], [7, 13, 1], [-7, -1, 1]]) {
      const [from, to] = [plus(monday, start), plus(monday, end)];
      const values = { ...(start !== 0 && { period_start: from }), ...(end !== 6 && { period_end: to }) };
      expect(said(await patchSheet(team[0], sheet, values)), JSON.stringify(values)).toEqual(LEFT_OUT(plus(monday, first), from, to));
      expect(await stored(sheet)).toEqual(before);
    }
    // The first and the last day of a period are in it. Without the hours the same change is saved.
    expectOk(await patchSheet(team[0], sheet, { period_start: plus(monday, 1), period_end: plus(monday, 4) }), 'just around them');
    for (const { id } of await app.database.query<{ id: string }>(`select id from psa_time_entry where psa_timesheet = '${sheet}' and entry_date > '${plus(monday, 1)}'`)) {
      expectOk(await team[0].user.call('DELETE', `${ENTRIES}/${id}`), 'delete');
    }
    expectOk(await patchSheet(team[0], sheet, { period_end: plus(monday, 1) }), 'without those hours');
  });

  test('also together with another project, in an import, and for who created it for somebody', async () => {
    const monday = '2025-02-10';
    const sheet = await weekOf(team[1], monday, [0, 3], admin);
    const before = await stored(sheet);
    const change = { period_end: plus(monday, 2) };
    const refused = LEFT_OUT(plus(monday, 3), monday, change.period_end);
    for (const person of [team[1], admin]) {
      expect(said(await patchSheet(person, sheet, change))).toEqual(refused);
      expect(said(await patchSheet(person, sheet, { ...change, psa_project: elsewhere }))).toEqual(refused);
      const rows = [{ id: sheet, ...change }];
      const imported = await person.user.call('POST', `${SHEETS}/import`, { format: 'json', writeMode: 'update', matchFields: ['id'], rows });
      expect(expectOk(imported, 'import').data).toMatchObject({ ok: 0, errors: 1 });
      expect(JSON.stringify(imported.data), 'import').toContain(refused[2]);
      expect(await stored(sheet)).toEqual(before);
    }
  });

  test('but one that holds such hours from before can be saved with the same period', async () => {
    const monday = '2025-02-24';
    const sheet = await weekOf(team[2], monday, [3]);
    const period = { period_start: monday, period_end: plus(monday, 2) };
    await app.database.query(`update psa_timesheet set period_end = '${period.period_end}' where id = '${sheet}'`); // as it was before this rule
    expectOk(await patchSheet(team[2], sheet, { ...period, notes: 'All columns' }), 'the same period');
    expect(said(await patchSheet(team[2], sheet, { period_end: plus(monday, 1) }))).toEqual(LEFT_OUT(plus(monday, 3), monday, plus(monday, 1)));
    expectOk(await patchSheet(team[2], sheet, { period_end: plus(monday, 3) }), 'a period that includes them');
  });

  test('and neither an entry nor a timesheet that is restored brings hours outside it', async () => {
    const monday = '2025-02-17';
    const sheet = await weekOf(team[2], monday, [0], admin);
    const { id: entry } = record(await add(admin, sheet, plus(monday, 3)), 'add');
    const remove = async (path: string) => expectOk(await admin.user.call('DELETE', path), 'delete').data.recycleBinEntryId as string;
    const restore = (path: string, bin: string) => admin.user.call('POST', `${path}/recycle-bin/${bin}/restore`, {});
    const line = await remove(`${ENTRIES}/${entry}`);
    expectOk(await patchSheet(admin, sheet, { period_end: plus(monday, 2) }), 'shorter');
    const before = await stored(sheet);
    const bin = await remove(`${SHEETS}/${sheet}`);
    expect((await restore(ENTRIES, line)).ok).toBe(false);
    expectOk(await restore(SHEETS, bin), 'restore');
    expect((await restore(ENTRIES, line)).status).toBe(409);
    expect(await stored(sheet)).toEqual(before);
  });
});

describe('a change of the period and hours on that day in the same moment', () => {
  /** Holds the timesheet, so that each call has read what it changes before the first of them is saved. They go on in the order given. */
  const queued = async (sheet: string, calls: (() => Promise<Answer>)[]) => {
    const begun: Promise<Answer>[] = [];
    await app.database.atOnce(async (database) => {
      await database.query(`select id from psa_timesheet where id = '${sheet}' for no key update`);
      for (const go of calls) {
        begun.push(go());
        await new Promise((done) => setTimeout(done, 1_000));
      }
    });
    return Promise.all(begun);
  };

  test('whichever comes second is refused, however the hours come', async () => {
    const week = (at: number) => plus('2025-03-03', 7 * at);
    const ways: ((sheet: string, monday: string, entry: string, bin: string) => () => Promise<Answer>)[] = [
      (sheet, monday) => () => add(admin, sheet, plus(monday, 5)),
      (_sheet, monday) => () => team[3].user.call('POST', ENTRIES, { psa_project: project, entry_date: plus(monday, 5), hours: 2 }),
      (_sheet, monday, entry) => () => admin.user.call('PATCH', `${ENTRIES}/${entry}`, { entry_date: plus(monday, 5) }),
      (_sheet, _monday, _entry, bin) => () => admin.user.call('POST', `${ENTRIES}/recycle-bin/${bin}/restore`, {}),
    ];
    for (const hoursFirst of [true, false]) {
      await Promise.all(ways.map(async (way, at) => {
        const monday = week(2 * at + Number(hoursFirst));
        const sheet = await weekOf(team[3], monday, [0], admin);
        const { id: entry } = record(await add(admin, sheet, plus(monday, 1)), 'add');
        const { id: gone } = record(await add(admin, sheet, plus(monday, 5)), 'add');
        const bin = expectOk(await admin.user.call('DELETE', `${ENTRIES}/${gone}`), 'delete').data.recycleBinEntryId;
        const hours = way(sheet, monday, entry, bin);
        const shorter = () => patchSheet(admin, sheet, { period_end: plus(monday, 4) });
        const [first, second] = await queued(sheet, hoursFirst ? [hours, shorter] : [shorter, hours]);
        const title = `way ${at}, ${hoursFirst ? 'hours' : 'period'} first`;
        expectOk(first, title);
        if (hoursFirst) expect(said(second), title).toEqual(LEFT_OUT(plus(monday, 5), monday, plus(monday, 4)));
        else expect([400, 409], `${title}: ${second.status} ${second.code}`).toContain(second.status);
        expect((await stored(sheet)).days.includes(plus(monday, 5)), title).toBe(hoursFirst);
      }));
    }
  });

  test('of many people at once, no hours end up outside their timesheet', async () => {
    const answers = (await Promise.all(team.flatMap((person) => Array.from({ length: 2 }, async (_, at) => {
      const monday = plus('2025-06-02', 7 * at);
      const sheet = await weekOf(person, monday, [0]);
      return Promise.all([add(person, sheet, plus(monday, 5)), patchSheet(person, sheet, { period_end: plus(monday, 4) }), add(person, sheet, plus(monday, 6))]);
    })))).flat();
    expect(answers.filter((answer) => answer.status >= 500)).toEqual([]);
    expect(await app.database.query(`select e.id from psa_time_entry e join psa_timesheet t on t.id = e.psa_timesheet where e.entry_date not between t.period_start and t.period_end`)).toEqual([]);
  });
});
