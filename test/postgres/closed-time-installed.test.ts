import { afterAll, beforeAll, expect, test } from 'vitest';
import { expectOk, startApp, type RunningApp } from '../kit/app';
import { people, staffedProject, type Person } from '../kit/people';

/** Closing time where the app is installed into a server, in a company whose day is not the one of UTC. */
let app: RunningApp;
let manager: Person;
let member: Person;
let finance: Person;
let settings: string;
const zone = new Date().getUTCHours() >= 10 ? 'Pacific/Kiritimati' : 'Pacific/Pago_Pago'; // there it is tomorrow already, or yesterday still
beforeAll(async () => {
  app = await startApp('objectstack.config.ts', { into: 'test/postgres/host.config.ts', settings: { OS_LOCALIZATION_TIMEZONE: zone } });
  [manager] = await people(app, 1, 'psa_project_manager');
  [member] = await people(app, 1, 'psa_team_member');
  [finance] = await people(app, 1, 'psa_finance');
  [{ id: settings }] = await app.database.query<{ id: string }>('select id from psa_settings');
});
afterAll(() => app?.stop());

const closedThrough = async () => (await app.database.query<{ day: string | null }>('select closed_through::text as day from psa_settings')).map(({ day }) => day?.slice(0, 10) ?? null);
const close = (day: string) => finance.user.action('psa_settings', 'close_time', { day, waiting: 0 }, settings);

test('clearing the sample data leaves closed time closed', async () => {
  const project = await staffedProject(app, manager, [member], 'Installed');
  expectOk(await close('2026-04-30'), 'close');
  const { data } = expectOk(await app.owner.call('POST', '/marketplace/install-local/app.objectstack.hotpsa/purge-sample-data', {}), 'clear the sample data');
  expect(data.deleted ?? data.data?.deleted).toBeGreaterThan(0);
  expect(await closedThrough()).toEqual(['2026-04-30']);
  expect((await member.user.call('POST', '/data/psa_time_entry', { psa_project: project.id, entry_date: '2026-04-15', hours: 1 })).code).toBe('RECORD_LOCKED');
  expectOk(await close('2026-05-31'), 'close on');
});

test('yesterday is that of the company', async () => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date());
  expect(today).not.toBe(new Date().toISOString().slice(0, 10));
  expect((await close(today)).status).toBe(400);
  const yesterday = new Date(Date.parse(today) - 86_400_000).toISOString().slice(0, 10);
  expectOk(await close(yesterday), 'close through yesterday');
  expect(await closedThrough()).toEqual([yesterday]);
});
