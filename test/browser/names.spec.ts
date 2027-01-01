import { devices, expect, test } from '@playwright/test';
import { startApp, type RunningApp } from '../kit/app';
import { people, type Person } from '../kit/people';
import { openAs } from './sign-in';

let app: RunningApp;
let member: Person;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  app = await startApp('objectstack.config.ts');
  [member] = await people(app, 1, 'psa_team_member');
});
test.afterAll(() => app?.stop());

const { defaultBrowserType: _, ...iPhone } = devices['iPhone 13']; // a describe block cannot change the browser
for (const [screen, use] of [['a computer', {}], ['a phone', iPhone]] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('a team member finds the app under the name Projects & Time', async ({ page }) => {
      await openAs(page, app, member.user);
      const head = page.getByRole('button', { name: 'Projects & Time' });
      await expect(head).toBeVisible();
      await expect(page).toHaveTitle(/^Projects & Time\b/);
      await head.click();
      // The list of apps: a menu on a computer, a page of its own on a phone.
      const list = page.getByRole('menu').or(page.getByRole('dialog', { name: 'Switch Application' }));
      await expect(list.getByRole('menuitem', { name: 'Projects & Time' }).or(list.getByRole('button', { name: 'Projects & Time' }))).toBeVisible();
      await expect(page.getByText(/PSA\b/)).toHaveCount(0);
    });
  });
}

test('an administrator finds four positions, and each begins with Project', async ({ page }) => {
  await openAs(page, app, app.owner);
  await page.goto(`${app.origin}/_console/apps/setup/sys_user_position`);
  await page.getByRole('link', { name: 'Positions', exact: true }).click();
  for (const name of ['Project Team Member', 'Project Manager', 'Project Director', 'Project Accountant']) {
    await expect(page.getByRole('main').getByText(name, { exact: true }).first()).toBeVisible();
  }
  await expect(page.getByRole('main').getByText(/^(Delivery Lead|Finance)$/)).toHaveCount(0);
});
