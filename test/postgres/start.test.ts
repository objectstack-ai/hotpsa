import { afterAll, beforeAll, expect, test } from 'vitest';
import { startApp, type RunningApp } from '../kit/app';

let app: RunningApp;
beforeAll(async () => {
  app = await startApp('objectstack.config.ts');
});
afterAll(() => app?.stop());

test('the built app starts on an empty database, and who is not signed in gets nothing', async () => {
  const { data } = await app.owner.call('GET', '/meta/app/psa');
  expect((data.item ?? data).label).toBe('Projects & Time');
  expect((await fetch(`${app.origin}/api/v1/meta/app/psa`)).status).toBe(401);
  expect((await fetch(`${app.origin}/api/v1/data/psa_project`)).status).toBe(401);
});

test('the demo projects are all there, and wait for a manager before they start', async () => {
  const names = ['Clinic Operations Pilot', 'Delivery Practice Enablement', 'Metering Platform Scoping', 'Regional Hub Rollout'];
  const rows = await app.database.query<{ name: string; status: string; project_manager: string | null }>(
    `select name, status, project_manager from psa_project where name in (${names.map((name) => `'${name}'`).join(', ')}) order by name`,
  );
  expect(rows).toEqual(names.map((name) => ({ name, status: 'draft', project_manager: null })));
});
