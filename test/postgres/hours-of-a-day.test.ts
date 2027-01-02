// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { expectOk, startApp, type Answer, type RunningApp, type User } from '../kit/app';
import { people, staffedProject, type Person } from '../kit/people';

/** At most 24 hours of one person on one day, over all projects: rule 32 of docs/phases/02/design.md. `hours-of-a-day-zone.test.ts` has the weeks to come. */
const ENTRIES = '/data/psa_time_entry';
let app: RunningApp;
let manager: Person;
let ana: Person;
let ben: Person;
let one: string;
let two: string;
/** A job takes one time entry a day, so a day with more than two entries needs a third project. */
let third: string;
beforeAll(async () => {
  app = await startApp('objectstack.config.ts');
  [manager] = await people(app, 1, 'psa_project_manager');
  [ana, ben] = await people(app, 2, 'psa_team_member');
  one = (await staffedProject(app, manager, [ana, ben], 'One')).id;
  two = (await staffedProject(app, manager, [ana, ben], 'Two')).id;
  third = (await staffedProject(app, manager, [ana, ben], 'Three')).id;
});
afterAll(() => app?.stop());

/** Each test has a Tuesday of its own. */
let tuesday = '2026-01-06';
const shift = (day: string, by: number) => new Date(Date.parse(day) + by * 86_400_000).toISOString().slice(0, 10);
const newDay = () => (tuesday = shift(tuesday, 7));

const book = (user: User, project: string, day: string, hours: number) => user.call('POST', ENTRIES, { psa_project: project, entry_date: day, hours });
const booked = async (user: User, project: string, day: string, hours: number) => {
  const { data } = expectOk(await book(user, project, day, hours), `book ${hours} hours`);
  return (data.record ?? data).id as string;
};
const change = (user: User, id: string, values: Record<string, unknown>) => user.call('PATCH', `${ENTRIES}/${id}`, values);
const remove = async (user: User, id: string) => expectOk(await user.call('DELETE', `${ENTRIES}/${id}`), 'delete').data.recycleBinEntryId as string;
const hoursOn = async (person: Person, day: string) =>
  (await app.database.query<{ hours: string }>(`select hours from psa_time_entry where owner_id = '${person.id}' and entry_date::date = '${day}'`))
    .map(({ hours }) => Number(hours)).sort((a, b) => a - b);
const said = ({ status, code, message }: Answer) => [status, code, message];
const tooManyOfTheirs = (day: string) => [
  400, 'DAY_ABOVE_24_HOURS', `With these hours this person would have more than 24 on ${day}, over all projects. Ask them which hours they have booked that day.`,
];
const tooMany = (day: string, before: number, total: number) => [
  400, 'DAY_ABOVE_24_HOURS', `You have booked ${before} hours on ${day} already, and with these it would be ${total}. A day takes at most 24 hours, over all projects.`,
];

test('24 hours pass, and 24.25 are refused', async () => {
  const day = newDay();
  expect((await book(ana.user, one, day, 24.25)).ok, 'in one entry').toBe(false);
  await booked(ana.user, one, day, 24);
  expect(said(await book(ana.user, two, day, 0.25))).toEqual(tooMany(day, 24, 24.25));
  expect(await hoursOn(ana, day)).toEqual([24]);
  // Neither the next day nor somebody else is touched.
  await booked(ana.user, one, shift(day, 1), 24);
  await booked(ben.user, one, day, 24);
});

test('16 hours on one project and 9 on another are refused, and leave no empty timesheet', async () => {
  const day = newDay();
  await booked(ana.user, one, day, 16);
  const sheets = () => app.database.query(`select id from psa_timesheet where owner_id = '${ana.id}'`);
  const before = await sheets();
  expect(said(await book(ana.user, two, day, 9))).toEqual(tooMany(day, 16, 25));
  expect(await sheets()).toEqual(before);
  await booked(ana.user, two, day, 7.5);
  await booked(ana.user, third, day, 0.5);
  expect(await hoursOn(ana, day)).toEqual([0.5, 7.5, 16]);
});

test('parts of an hour add up exactly', async () => {
  const day = newDay();
  await booked(ana.user, one, day, 8.1);
  await booked(ana.user, two, day, 8.2);
  const last = await booked(ana.user, third, day, 7.7); // 24.000000000000004 when they are added as they are
  expect(said(await change(ana.user, last, { hours: 7.95 }))).toEqual(tooMany(day, 16.3, 24.25));
});

test('an entry that is changed, or moved to another day, is judged as well', async () => {
  const day = newDay();
  await booked(ana.user, one, day, 16);
  const other = await booked(ana.user, two, day, 4);
  expect(said(await change(ana.user, other, { hours: 9 }))).toEqual(tooMany(day, 16, 25));
  expectOk(await change(ana.user, other, { hours: 8 }), 'up to 24');
  expectOk(await change(ana.user, other, { notes: 'Migration night' }), 'notes on a full day');
  const moving = await booked(ana.user, third, shift(day, 1), 1);
  expect(said(await change(ana.user, moving, { entry_date: day }))).toEqual(tooMany(day, 24, 25));
  const later = await booked(ana.user, third, shift(day, 7), 1);
  expect(said(await change(ana.user, later, { entry_date: day })), 'from another week').toEqual(tooMany(day, 24, 25));
  expect(await hoursOn(ana, day)).toEqual([8, 16]);
  await remove(ana.user, later); // on the day of the next test
  // Fewer hours make room, and so does an entry that leaves.
  expectOk(await change(ana.user, other, { hours: 7 }), 'fewer');
  expectOk(await change(ana.user, moving, { entry_date: day }), 'move');
  expectOk(await change(ana.user, other, { entry_date: shift(day, 2) }), 'leave');
  expect(await hoursOn(ana, day)).toEqual([1, 16]);
});

test('hours come back from the recycle bin only where there is room', async () => {
  const day = newDay();
  // An administrator alone restores, and this one created the timesheet.
  await app.owner.create('psa_timesheet', { psa_project: one, owner_id: ana.id, period_start: shift(day, -1), period_end: shift(day, 5) });
  await booked(ana.user, one, shift(day, 1), 1); // the timesheet stays for it
  const bin = await remove(ana.user, await booked(ana.user, one, day, 10));
  const since = await booked(ana.user, two, day, 16);
  const restore = () => app.owner.call('POST', `${ENTRIES}/recycle-bin/${bin}/restore`);
  expect(said(await restore())).toEqual(tooManyOfTheirs(day));
  expect(await hoursOn(ana, day)).toEqual([16]);
  await remove(ana.user, since);
  expectOk(await restore(), 'restore');
  expect(await hoursOn(ana, day)).toEqual([10]);
});

test('an import takes the rows that fit and refuses the others, wherever they stand in it', async () => {
  const day = newDay();
  const row = (project: string, on: string, hours: number) => ({ psa_project: project, entry_date: on, hours });
  const bring = async (rows: object[]) => {
    const { data } = expectOk(await ana.user.call('POST', `${ENTRIES}/import`, { format: 'json', rows }), 'import');
    return (data.results as { ok: boolean; error?: string }[]).map(({ ok, error }) => (ok ? 'taken' : error));
  };
  expect(await bring([row(one, shift(day, -1), 8), row(one, day, 16), row(two, day, 9), row(third, day, 8)])).toEqual([
    'taken', 'taken', expect.stringContaining(`You have booked 16 hours on ${day} already, and with these it would be 25.`), 'taken',
  ]);
  expect(await hoursOn(ana, day)).toEqual([8, 16]);
  expect(await bring([row(one, shift(day, 2), 8), row(one, '2099-01-05', 8)])).toEqual(['taken', expect.stringContaining('2099-01-05 is after this week.')]);
  expect([await hoursOn(ana, shift(day, 2)), await hoursOn(ana, '2099-01-05')]).toEqual([[8], []]);
});

test('who enters hours for somebody else is refused too, and does not learn how many there are', async () => {
  const day = newDay();
  await booked(ana.user, two, day, 16);
  const { id } = await app.owner.create('psa_timesheet', { psa_project: one, owner_id: ana.id, period_start: shift(day, -1), period_end: shift(day, 5) });
  const enter = (hours: number) => app.owner.call('POST', ENTRIES, { psa_timesheet: id, psa_project: one, entry_date: day, hours });
  expect(said(await enter(9))).toEqual(tooManyOfTheirs(day));
  expectOk(await enter(8), 'up to 24');
});

describe('two windows that save at the same moment, on two servers', () => {
  let another: string;
  let crowd: Person[];
  beforeAll(async () => {
    another = await app.startAnother();
    crowd = [ana, ben, ...await people(app, 6, 'psa_team_member')];
    for (const name of ['Here', 'There']) {
      const { id } = await staffedProject(app, manager, crowd, name);
      if (name === 'Here') one = id;
      else two = id;
    }
  });

  const ways: [string, (person: Person, day: string) => Promise<(() => Promise<Answer>)[]>, number[][]][] = [
    ['16 and 9 new hours', async (person, day) => [
      () => book(person.user, one, day, 16), () => book(person.user.at(another), two, day, 9),
    ], [[9], [16]]],
    ['new hours, and more hours on an entry', async (person, day) => {
      const id = await booked(person.user, one, day, 1);
      return [() => change(person.user, id, { hours: 16 }), () => book(person.user.at(another), two, day, 9)];
    }, [[1, 9], [16]]],
    ['two entries that move to the day', async (person, day) => {
      const [first, second] = [await booked(person.user, one, shift(day, 1), 16), await booked(person.user, two, shift(day, 2), 9)];
      return [() => change(person.user, first, { entry_date: day }), () => change(person.user.at(another), second, { entry_date: day })];
    }, [[9], [16]]],
  ];
  test.each(ways)('%s: one of the two is refused', async (_, prepare, outcomes) => {
    const day = newDay();
    const calls: (() => Promise<Answer>)[][] = [];
    for (const person of crowd) calls.push(await prepare(person, day));
    const answers = await Promise.all(calls.map((pair) => Promise.all(pair.map((call) => call()))));
    for (const [at, pair] of answers.entries()) {
      const refused = pair.filter((answer) => !answer.ok);
      expect(refused.map(({ status, code }) => [status, code]), crowd[at].user.email).toEqual([[400, 'DAY_ABOVE_24_HOURS']]);
      expect(outcomes).toContainEqual(await hoursOn(crowd[at], day));
    }
  });

  test('both wait while the person is held, and then follow one another', async () => {
    const day = newDay();
    let both!: Promise<Answer[]>;
    await app.database.atOnce(async (database) => {
      await database.query(`select id from sys_user where id = '${ben.id}' for update`);
      both = Promise.all([book(ben.user, one, day, 16), book(ben.user.at(another), two, day, 9)]);
      expect(await Promise.race([both, new Promise((done) => setTimeout(done, 1_500))]), 'they wait').toBeUndefined();
    });
    expect((await both).map((answer) => answer.ok).sort()).toEqual([false, true]);
    expect([[9], [16]]).toContainEqual(await hoursOn(ben, day));
  });
});
