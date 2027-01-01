import { afterAll, beforeAll, expect, test } from 'vitest';
import { expectOk, startApp, type RunningApp } from '../kit/app';
import { people, staffedProject } from '../kit/people';

/** The job itself, by a clock that stands still at 9:10 on a Monday in Tokyo, where it is ten past midnight in UTC (`reminder.config.ts`). */
let app: RunningApp;
beforeAll(async () => {
  app = await startApp('test/postgres/reminder.config.ts');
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

  // The settings answer beside `/api/v1`.
  expectOk(await app.owner.call('PUT', '/../settings/localization', { timezone: 'Asia/Tokyo' }), 'the time zone');
  // The manager is on the project too.
  const both = [manager.id, member.id].sort().map((person) => ({ person, week: '2026-03-02' }));
  await expect.poll(async () => (await weeks()).sort((a, b) => (a.person < b.person ? -1 : 1)), { timeout: 90_000 }).toEqual(both);
  const later = await runs();
  await expect.poll(runs, { timeout: 30_000 }).toBeGreaterThan(later + 1);
  for (const { id } of [manager, member]) {
    expect(await app.database.query(`select id from sys_inbox_message where user_id = '${id}'`)).toHaveLength(1);
  }
});
