// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp } from '../kit/app';
import { people, staffedProject, type Person } from '../kit/people';

/** A timesheet is always a whole week, from Monday to Sunday. The tests share two projects, and each takes weeks of its own. */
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
const create = (by: Person, values: object) => by.user.call('POST', SHEETS, { psa_project: project, ...values });
const book = (person: Person, day: string, hours = 2) => person.user.call('POST', ENTRIES, { psa_project: project, entry_date: day, hours });
const patchSheet = (person: Person, sheet: string, values: object) => person.user.call('PATCH', `${SHEETS}/${sheet}`, values);
const importSheets = async (by: Person, options: object, rows: object[]) =>
  expectOk(await by.user.call('POST', `${SHEETS}/import`, { format: 'json', ...options, rows }), 'import').data;
const daysOf = async (where: string) =>
  (await app.database.query<{ from: string; to: string }>(`select period_start::text as from, period_end::text as to from psa_timesheet where ${where} order by period_start, id`)).map((one) => [one.from, one.to]);
const stored = async (sheet: string) => ({
  sheet: await app.database.query(`select name, psa_project, owner_id, period_start::text, period_end::text, total_hours::float from psa_timesheet where id = '${sheet}'`),
  entries: await app.database.query(`select id, psa_project, entry_date::text from psa_time_entry where psa_timesheet = '${sheet}' order by id`),
});
const said = (answer: Answer) => [answer.status, answer.code, answer.message];
const KEPT = [400, 'VALIDATION_FAILED', 'A timesheet is always a whole week, from Monday to Sunday, so its days cannot be changed. Hours of another week go on the timesheet of that week.'];
const SEVERAL = (from: string, to: string) => [400, 'VALIDATION_FAILED',
  `A timesheet is always a whole week, from Monday to Sunday, and ${from} and ${to} are not in the same one. Create a timesheet for each week.`];

describe('nobody changes the days of a timesheet', () => {
  test('neither its start nor its end, with hours or without, and whoever asks', async () => {
    const monday = '2025-02-03';
    const own = record(await book(team[0], plus(monday, 1)), 'book').psa_timesheet as string;
    const given = record(await create(admin, { owner_id: team[1].id, period_start: monday }), 'create').id as string;
    for (const [sheet, who] of [[own, [team[0], admin]], [given, [team[1], admin]]] as const) {
      const before = await stored(sheet);
      for (const person of who) {
        for (const values of [
          { period_end: plus(monday, 4) }, { period_start: plus(monday, 1) }, { period_start: plus(monday, 7), period_end: plus(monday, 13) },
          { period_end: plus(monday, 13) }, { period_end: null }, { period_start: null }, { period_end: plus(monday, 4), psa_project: elsewhere }, { period_end: plus(monday, 4), notes: 'Too' },
        ]) {
          expect(said(await patchSheet(person, sheet, values)), JSON.stringify(values)).toEqual(KEPT);
          expect(await stored(sheet)).toEqual(before);
        }
        const data = { period_end: plus(monday, 4) };
        for (const [path, body] of [
          ['/batch', { operations: [{ object: 'psa_timesheet', action: 'update', id: sheet, data }] }],
          [`${SHEETS}/updateMany`, { records: [{ id: sheet, data }] }],
          [`${SHEETS}/batch`, { operation: 'upsert', records: [{ id: sheet, data }] }],
        ] as const) expect((await person.user.call('POST', path, body)).status, `${path} is closed for timesheets`).toBe(405);
        expect(await stored(sheet)).toEqual(before);
        const imported = await importSheets(person, { writeMode: 'update', matchFields: ['id'] }, [{ id: sheet, period_end: plus(monday, 4) }]);
        expect(imported).toMatchObject({ ok: 0, errors: 1 });
        expect(JSON.stringify(imported)).toContain(KEPT[2]);
        expect(await stored(sheet)).toEqual(before);
      }
    }
  });

  test('but one is saved with the days that it has, and moves to another project with its hours', async () => {
    const monday = '2025-02-10';
    const sheet = record(await book(team[0], plus(monday, 6)), 'book').psa_timesheet as string;
    const period = { period_start: monday, period_end: plus(monday, 6) };
    expectOk(await patchSheet(team[0], sheet, { ...period, notes: 'All columns' }), 'the same days');
    expect(await importSheets(team[0], { writeMode: 'update', matchFields: ['id'] }, [{ id: sheet, ...period, notes: 'Imported' }])).toMatchObject({ ok: 1, errors: 0 });
    expectOk(await patchSheet(team[0], sheet, { ...period, psa_project: elsewhere }), 'move');
    expect(await stored(sheet)).toMatchObject({ sheet: [{ name: `There · ${monday} – ${plus(monday, 6)}`, psa_project: elsewhere, ...period, total_hours: 2 }], entries: [{ psa_project: elsewhere }] });
  });

  test('so a Saturday is booked on the timesheet of its week, also after somebody tried to shorten that', async () => {
    const monday = '2026-02-02';
    const sheet = record(await book(team[2], monday), 'book').psa_timesheet as string;
    expect(said(await patchSheet(team[2], sheet, { period_end: '2026-02-06' }))).toEqual(KEPT);
    expect(record(await book(team[2], '2026-02-07'), 'book Saturday').psa_timesheet).toBe(sheet);
  });
});

describe('a new timesheet', () => {
  test('takes the Monday and the Sunday of any day that is given, for oneself and for somebody else', async () => {
    // A week with the end of a month in it, and one with the end of a year.
    for (const monday of ['2025-03-31', '2024-12-30']) {
      const whole = { period_start: monday, period_end: plus(monday, 6), name: `Here · ${monday} – ${plus(monday, 6)}` };
      for (let day = 0; day < 7; day++) {
        for (const [by, values] of [[team[3], {}], [admin, { owner_id: team[3].id }], [team[3], { period_end: plus(monday, 6 - day) }]] as const) {
          const { id } = record(await create(by, { ...values, period_start: plus(monday, day) }), `day ${day}`);
          expect((await stored(id)).sheet, `day ${day} ${Object.keys(values)}`).toMatchObject([{ owner_id: team[3].id, ...whole }]);
          expectOk(await by.user.call('DELETE', `${SHEETS}/${id}`), 'delete');
        }
      }
    }
    const imported = await importSheets(team[3], {}, [{ psa_project: project, period_start: '2025-03-05' }, { psa_project: project, period_start: '2025-03-10', period_end: '2025-03-14' }]);
    expect(imported).toMatchObject({ ok: 2, errors: 0 });
    expect(await daysOf(`owner_id = '${team[3].id}'`)).toEqual([['2025-03-03', '2025-03-09'], ['2025-03-10', '2025-03-16']]);
  });

  test('is never for several weeks, and not without a day', async () => {
    for (const [from, to] of [['2025-08-01', '2025-08-31'], ['2025-08-04', '2025-08-11'], ['2025-08-10', '2025-08-11'], ['2025-08-11', '2025-08-10']]) {
      for (const [by, values] of [[team[4], {}], [admin, { owner_id: team[4].id }]] as const) {
        expect(said(await create(by, { ...values, period_start: from, period_end: to }))).toEqual(SEVERAL(from, to));
      }
      const imported = await importSheets(team[4], {}, [{ psa_project: project, period_start: from, period_end: to }]);
      expect(imported).toMatchObject({ ok: 0, errors: 1 });
      expect(JSON.stringify(imported)).toContain(SEVERAL(from, to)[2]);
    }
    for (const values of [{}, { period_end: '2025-08-10' }, { period_start: '', period_end: '2025-08-31' }, { period_start: null, period_end: '2025-08-31' }]) {
      expect((await create(team[4], values)).status, JSON.stringify(values)).toBe(400);
    }
    // The platform alone would take some of these, such as a time after a space, and save the days as they are.
    const unread = ['soon', '2025-02-30', '2025-08-05x', '+002025-08-05', '2025-08-05 00:00:00', '2025-08-05 ', ' 2025-08-05', '2025-08-05Z', 0, false];
    const NO_DAY = [400, 'VALIDATION_FAILED', 'Write the days of a timesheet as year, month and day, such as 2026-01-31, and only days that exist.'];
    for (const day of unread) {
      for (const values of [{ period_start: day }, { period_start: day, period_end: '2025-08-31' }, { period_start: '2025-08-05', period_end: day }]) {
        expect(said(await create(team[4], values)), JSON.stringify(values)).toEqual(NO_DAY);
      }
    }
    expect(await daysOf(`owner_id = '${team[4].id}'`)).toEqual([]);
  });
});

describe('there is one timesheet for each person, project and week', () => {
  test('whichever day of the week is given for the second one', async () => {
    const monday = '2025-04-07';
    const { id } = record(await create(team[0], { period_start: plus(monday, 2) }), 'create');
    for (const [by, values] of [[team[0], {}], [admin, { owner_id: team[0].id }]] as const) {
      for (const day of [0, 2, 6]) expect(said(await create(by, { ...values, period_start: plus(monday, day) })).slice(0, 2)).toEqual([409, 'DUPLICATE_VALUE']);
    }
    // Nor by what comes back from the recycle bin, or is given to somebody who has one.
    const theirs = record(await create(admin, { owner_id: team[1].id, period_start: monday }), 'create').id as string;
    const given = await patchSheet(admin, theirs, { owner_id: team[0].id });
    expect([given.status, given.code]).toEqual([409, 'UNIQUE_VIOLATION']);
    const bin = expectOk(await team[0].user.call('DELETE', `${SHEETS}/${id}`), 'delete').data.recycleBinEntryId;
    expectOk(await create(team[0], { period_start: plus(monday, 4) }), 'another one');
    expect((await admin.user.call('POST', `${SHEETS}/recycle-bin/${bin}/restore`, {})).status).toBe(409);
    expect(await daysOf(`period_start between '${plus(monday, -6)}' and '${plus(monday, 6)}' and owner_id = '${team[0].id}'`)).toEqual([[monday, plus(monday, 6)]]);
  });

  test('also when several are made for it in the same moment, each with another day, beside hours that are booked', async () => {
    const mondays = ['2025-06-02', '2025-06-09', '2025-06-16'];
    const answers = (await Promise.all(mondays.flatMap((monday) => team.flatMap((person) => [
      ...[0, 3, 6].map((day) => create(person, { period_start: plus(monday, day) })),
      create(admin, { owner_id: person.id, period_start: plus(monday, 1) }),
      book(person, plus(monday, 5)),
    ])))).filter((answer) => !answer.ok);
    expect([...new Set(answers.map((answer) => `${answer.status} ${answer.code}`))].filter((one) => !['409 DUPLICATE_VALUE', '409 UNIQUE_VIOLATION', '409 CONCURRENT_UPDATE'].includes(one))).toEqual([]);
    for (const { id } of team) expect(await daysOf(`owner_id = '${id}' and psa_project = '${project}' and period_start between '2025-05-26' and '2025-06-22'`)).toEqual(mondays.map((monday) => [monday, plus(monday, 6)]));
  });

  test('and no timesheet of this file is anything but a whole week', async () => {
    expect(await app.database.query(`select id from psa_timesheet where extract(isodow from period_start) <> 1 or period_end::date - period_start::date <> 6`)).toEqual([]);
    expect(await app.database.query(`select e.id from psa_time_entry e join psa_timesheet t on t.id = e.psa_timesheet where e.entry_date not between t.period_start and t.period_end`)).toEqual([]);
  });
});
