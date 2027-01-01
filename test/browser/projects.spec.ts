import { devices, expect, test } from '@playwright/test';
import { expectOk, startApp, type RunningApp } from '../kit/app';
import { people, staffedProject, type Person } from '../kit/people';
import { openAs } from './sign-in';

let app: RunningApp;
let manager: Person;
let member: Person;
let project: { id: string };
test.beforeAll(async () => {
  test.setTimeout(180_000);
  app = await startApp('objectstack.config.ts');
  [manager] = await people(app, 1, 'psa_project_manager');
  [member] = await people(app, 1, 'psa_team_member');
  project = await staffedProject(app, manager, [member], 'Harbor Rollout');
});
test.afterAll(() => app?.stop());

const { defaultBrowserType: _, ...iPhone } = devices['iPhone 13']; // a describe block cannot change the browser
for (const [screen, use] of [['a computer', {}], ['a phone', iPhone]] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('the project manager sees the margin of a project', async ({ page }) => {
      await openAs(page, app, manager.user, `psa_project/record/${project.id}`);
      await expect(page.getByText('Harbor Rollout').first()).toBeVisible();
      await expect(page.getByText('Gross Margin').first()).toBeVisible();
    });

    test('a team member opens the same project and sees no money', async ({ page }) => {
      await openAs(page, app, member.user, `psa_project/record/${project.id}`);
      await expect(page.getByText('Harbor Rollout').first()).toBeVisible();
      await expect(page.getByText('Lock Time').first()).toBeVisible(); // the money group is there, without the money
      await expect(page.getByText(/Gross Margin|Planned Revenue|Labor Cost/)).toHaveCount(0);
    });
  });
}

test('a team member submits their week with the button', async ({ page }) => {
  const entry = { psa_project: project.id, entry_date: '2026-03-04', hours: 8 };
  expectOk(await member.user.call('POST', '/data/psa_time_entry', entry), 'book');
  const [sheet] = await app.database.query<{ id: string }>(`select id from psa_timesheet where psa_project = '${project.id}'`);
  await openAs(page, app, member.user, `psa_timesheet/record/${sheet.id}`);
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(page.getByText(/submitted for approval/)).toBeVisible();
  const [{ status }] = await app.database.query<{ status: string }>(`select status from psa_timesheet where id = '${sheet.id}'`);
  expect(status).toBe('submitted');
});
