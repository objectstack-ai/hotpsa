import { resolve } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { expectOk, startApp, type RunningApp } from '../kit/app';
import { people, staffedProject } from '../kit/people';

/** The job itself. The clock of the server started at 0:10 UTC on a Monday, which is 9:10 in Tokyo, and runs on from there. */
let app: RunningApp;
beforeAll(async () => {
  const shift = Date.parse('2026-03-09T00:10:00Z') - Date.now();
  app = await startApp('test/postgres/reminder.config.ts', {
    settings: { NODE_OPTIONS: `--require ${resolve(import.meta.dirname, '../kit/clock.cjs')}`, TEST_CLOCK_SHIFT: String(shift) },
  });
});
afterAll(() => app?.stop());

test('the schedule follows the time zone of the company, also when it is changed while the app runs', async () => {
  const [manager] = await people(app, 1, 'psa_project_manager');
  const [member] = await people(app, 1, 'psa_team_member');
  await staffedProject(app, manager, [member], 'By the clock');
  const runs = async () => Number((await app.database.query<{ n: string }>(`select count(*) as n from sys_job_run where job_name = 'psa_timesheet_reminder' and status = 'success'`))[0].n);
  const weeks = () => app.database.query<{ person: string; week: string }>(`select person, week_start::date::text as week from psa_person_week`);

  const before = await runs();
  await expect.poll(runs, { timeout: 30_000 }).toBeGreaterThan(before + 1);
  expect(await weeks(), 'in UTC it is not 9 yet').toEqual([]);
  const [{ at }] = await app.database.query<{ at: string }>(`select min(started_at at time zone 'UTC')::date::text as at from sys_job_run`);
  expect(at, 'the clock of the server').toBe('2026-03-09');

  // The settings answer beside `/api/v1`.
  expectOk(await app.owner.call('PUT', '/../settings/localization', { timezone: 'Asia/Tokyo' }), 'the time zone');
  // The manager is on the project too.
  const both = [manager.id, member.id].sort().map((person) => ({ person, week: '2026-03-02' }));
  await expect.poll(async () => (await weeks()).sort((a, b) => (a.person < b.person ? -1 : 1)), { timeout: 90_000 }).toEqual(both);
  // Who joins now is not asked for last week any more, and nobody is asked again.
  const [late] = await people(app, 1, 'psa_team_member');
  await staffedProject(app, manager, [late], 'Joined later');
  const later = await runs();
  await expect.poll(runs, { timeout: 30_000 }).toBeGreaterThan(later + 1);
  expect(await weeks()).toHaveLength(2);
  for (const { id } of [manager, member]) {
    expect(await app.database.query(`select id from sys_inbox_message where user_id = '${id}'`)).toHaveLength(1);
  }
});
