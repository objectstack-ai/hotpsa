import { afterEach, describe, expect, it, vi } from 'vitest';
import { TimesheetReminderJob } from './src/jobs/index.js';

// When the job of Monday does its work. What it does then is tested on the running app (test/postgres/person_week.test.ts).
type Query = { where: Record<string, unknown> };
const run = async (instant: string, timezone: string | undefined, asked = false) => {
  vi.useFakeTimers({ now: new Date(instant), toFake: ['Date'] });
  const made: string[] = [];
  const find = (object: string, { where }: Query) => {
    if (object === 'psa_project') return [{ id: 'project' }];
    if (object === 'psa_project_member') return [{ id: 'staffing', person: 'one' }, { id: 'again', person: 'one' }];
    return object === 'psa_person_week' && asked && !('person' in where) ? [{ id: 'week', person: 'somebody else' }] : [];
  };
  const api = {
    object: (object: string) => ({
      find: async (query: Query) => find(object, query),
      insert: async (row: { person: string; week_start: string }) => made.push(`${row.person} ${row.week_start}`),
    }),
    transaction: (work: (tx: unknown) => unknown) => work(api),
  };
  const script = new Function('ctx', `return (async () => { ${(TimesheetReminderJob.body as { source: string }).source} })()`);
  await script({ api, timezone, log: { info: () => undefined, error: () => undefined } });
  return made;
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

  it('later that Monday it makes up for a run that did not happen, and does not ask who joined since', async () => {
    expect(await run('2026-03-09T15:00:00Z', 'UTC')).toEqual(['one 2026-03-02']);
    expect(await run('2026-03-09T15:00:00Z', 'UTC', true)).toEqual([]);
  });
});
