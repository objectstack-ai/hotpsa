import { afterAll, beforeAll, expect, test } from 'vitest';
import { startApp, type RunningApp } from '../kit/app';

let app: RunningApp;
beforeAll(async () => {
  app = await startApp('objectstack.config.ts');
});
afterAll(() => app?.stop());

test('the built app starts on an empty database, and who is not signed in gets nothing', async () => {
  const { data } = await app.owner.call('GET', '/meta/app/psa');
  expect((data.item ?? data).label).toBe('HotPSA');
  expect((await fetch(`${app.origin}/api/v1/meta/app/psa`)).status).toBe(401);
  expect((await fetch(`${app.origin}/api/v1/data/psa_project`)).status).toBe(401);
});
