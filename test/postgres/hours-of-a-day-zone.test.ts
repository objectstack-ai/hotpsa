// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { resolve } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { expectOk, startApp, type RunningApp } from '../kit/app';
import { people, staffedProject, type Person } from '../kit/people';

/**
 * No hours after the Sunday of this week, in the time zone of the company: rule 32 of docs/phases/02/design.md. The clock of the server starts at
 * 0:10 UTC on Monday 9 March 2026. Then it is 23:10 on Sunday in Cape Verde.
 */
let app: RunningApp;
let member: Person;
let project: string;
beforeAll(async () => {
  app = await startApp('objectstack.config.ts', {
    settings: {
      NODE_OPTIONS: `--require ${resolve(import.meta.dirname, '../kit/clock.cjs')}`,
      TEST_CLOCK_SHIFT: String(Date.parse('2026-03-09T00:10:00Z') - Date.now()),
    },
  });
  const [manager] = await people(app, 1, 'psa_project_manager');
  [member] = await people(app, 1, 'psa_team_member');
  project = (await staffedProject(app, manager, [member], 'Around midnight')).id;
});
afterAll(() => app?.stop());

const book = (day: string) => member.user.call('POST', '/data/psa_time_entry', { psa_project: project, entry_date: day, hours: 1 });
const late = (day: string, sunday: string) => ({
  status: 400, code: 'DAY_AFTER_THIS_WEEK', message: `${day} is after this week. Hours can be booked through Sunday, ${sunday}.`,
});
const days = async () =>
  (await app.database.query<{ day: string }>(`select entry_date::date::text as day from psa_time_entry where owner_id = '${member.id}' order by 1`)).map(({ day }) => day);

test('early on Monday the new week is open, through its Sunday', async () => {
  const { data } = expectOk(await book('2026-03-09'), 'this Monday');
  expectOk(await book('2026-03-15'), 'this Sunday');
  expect(await book('2026-03-16')).toMatchObject(late('2026-03-16', '2026-03-15'));
  expect(await book('2030-01-01')).toMatchObject(late('2030-01-01', '2026-03-15'));
  const move = { entry_date: '2026-03-16' };
  expect(await member.user.call('PATCH', `/data/psa_time_entry/${(data.record ?? data).id}`, move), 'hours that move there').toMatchObject(late('2026-03-16', '2026-03-15'));
  expect(await days()).toEqual(['2026-03-09', '2026-03-15']);
});

test('where it is still Sunday, late in the evening, that Sunday passes and the next Monday is refused', async () => {
  // The settings answer beside `/api/v1`.
  expectOk(await app.owner.call('PUT', '/../settings/localization', { timezone: 'Atlantic/Cape_Verde' }), 'the time zone');
  await expect.poll(() => book('2026-03-16'), { timeout: 30_000 }).toMatchObject(late('2026-03-16', '2026-03-08'));
  // The hours of the test before go first, since a day takes one entry for a job.
  const [{ id }] = await app.database.query<{ id: string }>(`select id from psa_time_entry where owner_id = '${member.id}' and entry_date::date = '2026-03-09'`);
  expectOk(await member.user.call('DELETE', `/data/psa_time_entry/${id}`), 'delete');
  expect(await book('2026-03-09')).toMatchObject(late('2026-03-09', '2026-03-08'));
  expectOk(await book('2026-03-08'), 'this Sunday');
  expect(await days()).toEqual(['2026-03-08', '2026-03-15']);
});

test('and My Week is the week that ends on that Sunday', async () => {
  const { data } = expectOk(await member.user.action('psa_person_week', 'my_week', {}), 'My Week');
  expect((data.result ?? data).week_start).toBe('2026-03-02');
});
