import { afterEach, describe, expect, it, vi } from 'vitest';
import { TimesheetReminderJob } from './src/jobs/index.js';
import { checkWeekByClock, checkWeekByHand } from './src/logic/check_week.js';

// When the job of Monday does its work. What it does then is tested on the running app (test/postgres/person_week.test.ts).
type Query = { where: Record<string, unknown> };
type Before = { run?: [started: string, completed: string]; firstAsked?: string };
/**
 * `before`: a run of the job that did not fail, and when the first person was asked. `press`: an administrator starts it by hand, and every person
 * takes that many seconds.
 */
const run = async (instant: string, timezone: string | undefined, before: Before = {}, press?: { people: string[]; seconds: number }) => {
  vi.useFakeTimers({ now: new Date(instant), toFake: ['Date'] });
  const made: string[] = [];
  const find = (object: string, { where }: Query) => {
    if (object === 'psa_project') return [{ id: 'project' }];
    if (object === 'psa_project_member') return (press?.people ?? ['one', 'one']).map((person, n) => ({ id: `staffing ${n}`, person }));
    if (object === 'psa_person_week') return before.firstAsked && !('person' in where) ? [{ id: 'week', person: 'somebody else', checked_at: before.firstAsked }] : [];
    if (object !== 'sys_job_run' || !before.run || where.status !== 'success' || where.job_name !== TimesheetReminderJob.name) return [];
    const [since, until] = [where.started_at, where.completed_at] as { $gte: string }[];
    return before.run[0] >= since.$gte && before.run[1] >= until.$gte ? [{ id: 'run' }] : [];
  };
  const api = {
    object: (object: string) => ({
      find: async (query: Query) => find(object, query),
      insert: async (row: { person: string; week_start: string; checked_at?: string }) => {
        if (!row.checked_at) return; // a week that is made ahead, and not one that is asked for
        made.push(`${row.person} ${row.week_start}`);
        if (press) vi.setSystemTime(Date.now() + press.seconds * 1_000);
      },
    }),
    transaction: (work: (tx: unknown) => unknown) => work(api),
  };
  const ctx = { api, timezone, log: { info: () => undefined, error: () => undefined } } as unknown as Parameters<typeof checkWeekByClock>[0];
  expect(TimesheetReminderJob.handler).toBe(checkWeekByClock);
  const answer = press ? await checkWeekByHand({ monday: '2026-03-09' }, ctx) : await checkWeekByClock(ctx);
  return press ? answer : made;
};

describe('the reminder on Monday', () => {
  afterEach(() => vi.useRealTimers());

  it.each([
    ['8:45 in Tokyo', '2026-03-08T23:45:00Z', 'Asia/Tokyo', []],
    ['9:00 in Tokyo', '2026-03-09T00:00:00Z', 'Asia/Tokyo', ['one 2026-03-02']],
    ['8:45 in Kathmandu', '2026-03-09T03:00:00Z', 'Asia/Kathmandu', []],
    ['9:00 in Kathmandu', '2026-03-09T03:15:00Z', 'Asia/Kathmandu', ['one 2026-03-02']],
    ['8:45 in New York, a day after the clocks changed', '2026-03-09T12:45:00Z', 'America/New_York', []],
    ['9:00 in New York, a day after the clocks changed', '2026-03-09T13:00:00Z', 'America/New_York', ['one 2026-03-02']],
    ['9:00 on Kiritimati, while it is Sunday in UTC', '2026-03-08T19:00:00Z', 'Pacific/Kiritimati', ['one 2026-03-02']],
    ['23:45 in Pago Pago, while it is Tuesday in UTC', '2026-03-10T10:45:00Z', 'Pacific/Pago_Pago', ['one 2026-03-02']],
    ['9:00 in UTC, when the company has set no time zone', '2026-03-09T09:00:00Z', undefined, ['one 2026-03-02']],
    ['9:00 on Sunday', '2026-03-08T09:00:00Z', 'UTC', []],
    ['9:00 on Tuesday', '2026-03-10T09:00:00Z', 'UTC', []],
  ])('at %s', async (_, instant, timezone, expected) => {
    expect(await run(instant, timezone)).toEqual(expected);
  });

  const NINE: [string, string] = ['2026-03-09T09:00:00.300Z', '2026-03-09T09:00:04.000Z'];
  it.each([
    ['no run before', {}, ['one 2026-03-02']],
    ['a run at 9 that asked everybody', { run: NINE, firstAsked: '2026-03-09T09:00:01.000Z' }, []],
    ['a run that asked some and failed', { firstAsked: '2026-03-09T09:00:01.000Z' }, ['one 2026-03-02']],
    ['a run that was too early by the time zone that was set then', { run: NINE }, ['one 2026-03-02']],
    ['the same, and one after it that asked some and failed', { run: NINE, firstAsked: '2026-03-09T14:45:01.000Z' }, ['one 2026-03-02']],
    ['a run just before 9, after an administrator had asked some', { run: ['2026-03-09T08:59:55.000Z', '2026-03-09T08:59:56.000Z'], firstAsked: '2026-03-09T08:50:00.000Z' }, ['one 2026-03-02']],
  ] as [string, Before, string[]][])('at 15:00 it makes up for a run that did not ask everybody, and does not ask who joined since: %s', async (_, before, expected) => {
    expect(await run('2026-03-09T15:00:30.400Z', 'UTC', before)).toEqual(expected);
  });

  it('by hand it stops after 15 seconds, before the platform breaks it off, and says how many are left', async () => {
    expect(await run('2026-03-09T15:00:00Z', 'UTC', {}, { people: ['a', 'b', 'c', 'd', 'e'], seconds: 6 })).toEqual({ asked: 3, left: 2 });
    expect(await run('2026-03-09T15:00:00Z', 'UTC', {}, { people: ['a', 'b'], seconds: 6 })).toEqual({ asked: 2, left: 0 });
  });
});
