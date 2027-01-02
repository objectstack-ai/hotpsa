// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { devices, expect, test } from '@playwright/test';
import { expectOk, startApp, type RunningApp } from '../kit/app';
import { people, staffedProject, type Person } from '../kit/people';
import { openAs } from './sign-in';

/** A project manager finds the job whose estimate is missing, and enters the hours left in a dialog of its own, while somebody books on that job. */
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

const { defaultBrowserType: _, ...iPhone } = devices['iPhone 13']; // a describe block cannot change the browser
for (const [screen, use, month] of [['a computer', {}, '02'], ['a phone', iPhone, '03']] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('the manager enters the hours left from the list, and hours booked meanwhile are counted', async ({ page }) => {
      const { id, job } = await staffedProject(app, manager, [member], `Left on ${screen}`);
      expectOk(await manager.user.call('PATCH', `/data/psa_project/${id}`, { billing_type: 'fixed_fee' }), 'fixed fee');
      const submit = async (day: string, hours: number) => {
        const { data } = expectOk(await member.user.call('POST', '/data/psa_time_entry', { psa_project: id, entry_date: day, hours }), 'book');
        expectOk(await member.user.call('PATCH', `/data/psa_timesheet/${(data.record ?? data).psa_timesheet}`, { status: 'submitted' }), 'submit');
      };
      await submit(`2026-${month}-03`, 7);

      await openAs(page, app, manager.user, 'psa_project_job/view/estimates_to_update');
      await expect(page.getByText('Estimate Missing').first()).toBeVisible();
      await page.getByText(`Left on ${screen} job`).first().click();
      await page.getByRole('button', { name: 'Estimate Hours Left', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Estimate Hours Left' });
      await expect(dialog.getByText(`How many hours does Left on ${screen} job still need from now on?`)).toBeVisible();
      await expect(dialog.getByText('Submitted Hours')).toBeVisible();
      await submit(`2026-${month}-10`, 5); // while the dialog is open
      await dialog.getByRole('spinbutton', { name: 'Hours Left' }).fill('40');
      await dialog.getByRole('button', { name: 'Save Estimate' }).click();
      await expect(dialog).toBeHidden();
      await expect.poll(async () => (await app.database.query(
        `select hours_left::float, expected_hours::float, estimate_mark from psa_project_job where id = '${job}'`))[0]).toEqual({ hours_left: 40, expected_hours: 52, estimate_mark: null });
      await expect(page.getByText('Estimate Missing')).toHaveCount(0);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/job-${month}.png`, fullPage: true });
    });
  });
}

test('a team member reads the hours left, and has neither the button nor the list', async ({ page }) => {
  const { job } = await staffedProject(app, manager, [member], 'Read by the team');
  expectOk(await manager.user.action('psa_project_job', 'estimate_hours_left', { hours_left: 33 }, job), 'estimate');
  await openAs(page, app, member.user, `psa_project_job/record/${job}`);
  await expect(page.getByText('Hours Left', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('33.00').first()).toBeVisible();
  await expect(page.getByText('Amount Left')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Estimate Hours Left' })).toHaveCount(0);
  await expect(page.getByText('Estimates to Update')).toHaveCount(0);
});
