// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { devices, expect, test, type Page } from '@playwright/test';
import { expectOk, startApp, type RunningApp } from '../kit/app';
import { people, staffedProject, type Person } from '../kit/people';
import { openAs } from './sign-in';

/** A project manager puts a wrongly typed price right: they are told first how many hours of which days change, and say yes with that number (rule 3). */
let app: RunningApp;
let manager: Person;
let member: Person;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  app = await startApp('objectstack.config.ts');
  [manager] = await people(app, 1, 'psa_project_manager');
  [member] = await people(app, 1, 'psa_team_member');
});
test.afterAll(() => app?.stop());

const mistyped = async (name: string, day: string) => {
  const project = await staffedProject(app, manager, [member], name);
  expectOk(await manager.user.call('PATCH', `/data/psa_project_job/${project.job}`, { bill_rate: 15 }), 'type it wrongly');
  expectOk(await member.user.call('POST', '/data/psa_time_entry', { psa_project: project.id, entry_date: day, hours: 7.5 }), 'book');
  return project;
};
const menu = async (page: Page) => {
  await page.getByRole('button', { name: 'More actions', exact: true }).click();
  await expect(page.getByRole('menuitem').first()).toBeVisible();
};

const { defaultBrowserType: _, ...iPhone } = devices['iPhone 13']; // a describe block cannot change the browser
for (const [screen, use, phone, day] of [['a computer', {}, false, '2026-03-03'], ['a phone', iPhone, true, '2026-03-10']] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);
    test('a project manager corrects the rate of a job', async ({ page }, info) => {
      const { job } = await mistyped(`Mistyped on ${screen}`, day);
      const prices = async () => (await app.database.query<{ job: number; hour: number }>(
        `select j.bill_rate::float as job, e.bill_rate::float as hour from psa_project_job j join psa_time_entry e on e.psa_project_job = j.id where j.id = '${job}'`))[0];
      await openAs(page, app, manager.user, `psa_project_job/record/${job}`);
      await menu(page);
      await page.getByRole('menuitem', { name: 'Correct Rate', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Correct Rate' });
      await dialog.getByLabel('Wrong Price').fill('15');
      await dialog.getByLabel('Right Price').fill('150');
      await dialog.getByLabel('Reason').fill('A zero was missing');
      await dialog.getByRole('button', { name: 'Correct Rate' }).click();
      await expect(page.getByText(`7.5 hours will take the right price: ${day} (7.5).`).first()).toBeVisible();
      await page.screenshot({ path: info.outputPath('told.png') });
      await expect(dialog.getByLabel('Reason')).toHaveValue('A zero was missing');
      expect(await prices()).toEqual({ job: 15, hour: 15 });

      await dialog.getByLabel('Hours to Change').fill('7.5');
      await dialog.getByRole('button', { name: 'Correct Rate' }).click();
      await expect(dialog).toBeHidden();
      await expect(page.getByText('7.5 hours took the right price.').first()).toBeVisible();
      expect(await prices()).toEqual({ job: 150, hour: 150 });
      // A phone has no room for all lists of the job beside each other.
      if (phone) await page.getByRole('button', { name: /^More \d/ }).or(page.getByRole('tab', { name: /^More \d/ })).click();
      await page.getByRole(phone ? 'menuitem' : 'tab', { name: /^Rate Changes/ }).click();
      await expect(page.getByText('A zero was missing').first()).toBeVisible();
      await page.screenshot({ path: info.outputPath('kept.png'), fullPage: true });
      await expect(page.getByRole('button', { name: 'New', exact: true })).toHaveCount(0);
    });
  });
}

test('a team member is not offered it, and sees no list of what was put right', async ({ page }) => {
  const { job } = await mistyped('Read by the team', '2026-03-17');
  await openAs(page, app, member.user, `psa_project_job/record/${job}`);
  await expect(page.getByText('Not Submitted', { exact: true }).first()).toBeVisible();
  await menu(page);
  await expect(page.getByRole('menuitem', { name: 'Correct Rate' })).toHaveCount(0);
  await expect(page.getByText('Rate Changes')).toHaveCount(0);
});
