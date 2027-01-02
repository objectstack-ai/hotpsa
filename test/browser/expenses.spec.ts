// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { devices, expect, test } from '@playwright/test';
import { expectOk, startApp, type RunningApp } from '../kit/app';
import { people, staffedProject, type Person } from '../kit/people';
import { openAs } from './sign-in';

let app: RunningApp;
let manager: Person;
let team: Person[];
let project: string;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  app = await startApp('objectstack.config.ts');
  [manager] = await people(app, 1, 'psa_project_manager');
  team = await people(app, 2, 'psa_team_member');
  project = (await staffedProject(app, manager, team, 'Harbor Rollout')).id;
});
test.afterAll(() => app?.stop());

const { defaultBrowserType: _, ...iPhone } = devices['iPhone 13']; // a describe block cannot change the browser
const statusOf = async (name: string) => (await app.database.query<{ status: string; amount: string }>(`select status, amount from psa_expense where name = '${name}'`)).map(({ status, amount }) => [status, Number(amount)])[0];

for (const [n, [screen, use]] of ([['a computer', {}], ['a phone', iPhone]] as const).entries()) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('a team member enters an expense and submits it', async ({ page }) => {
      const name = `Train ${n}`;
      await openAs(page, app, team[n].user);
      await page.getByRole('link', { name: 'My Expenses' }).first().click();
      await expect(page.getByRole('link', { name: /^(Expenses to Approve|All Expenses)$/ })).toHaveCount(0);
      await page.getByRole('button', { name: 'New', exact: false }).first().click();
      await page.getByLabel(/^What For/).first().fill(name);
      await page.getByRole('combobox', { name: /Project/ }).or(page.getByLabel(/^Project/)).first().click();
      await page.getByText('Harbor Rollout').last().click();
      await page.getByLabel(/^Date/).first().fill('2026-03-04');
      await page.getByLabel(/^Amount/).first().fill('84.50');
      await page.getByRole('button', { name: /^(Create|Save)/ }).first().click();
      await expect.poll(() => statusOf(name)).toEqual(['draft', 84.5]);
      const [{ id }] = await app.database.query<{ id: string }>(`select id from psa_expense where name = '${name}'`);
      await page.goto(`${app.origin}/_console/apps/app.objectstack.hotpsa/psa_expense/record/${id}`);
      await page.getByRole('button', { name: 'Submit', exact: true }).first().click();
      await expect.poll(() => statusOf(name)).toEqual(['submitted', 84.5]);
    });

    test('the project manager finds it, approves it, and sends it back', async ({ page }) => {
      const { id } = await team[n].user.create('psa_expense', { name: `Hotel ${n}`, psa_project: project, expense_date: '2026-03-05', amount: 120, status: 'submitted' });
      await openAs(page, app, manager.user);
      await page.getByRole('link', { name: 'Expenses to Approve' }).first().click();
      await expect(page.getByText(`Hotel ${n}`).first()).toBeVisible();
      await page.getByText(`Hotel ${n}`).first().click();
      await expect(page.getByRole('button', { name: 'Approve', exact: true }).first()).toBeVisible();
      const [request] = await app.database.query<{ id: string }>(`select id from sys_approval_request where record_id = '${id}'`);
      expectOk(await manager.user.call('POST', `/approvals/requests/${request.id}/approve`, { comment: 'ok' }), 'approve');
      await page.goto(`${app.origin}/_console/apps/app.objectstack.hotpsa/psa_expense/record/${id}`);
      await page.getByRole('button', { name: 'Send Back', exact: true }).first().click();
      const dialog = page.getByRole('dialog');
      await dialog.locator('textarea').fill('The receipt is missing');
      await dialog.getByRole('button', { name: 'Send Back' }).click();
      await expect.poll(() => statusOf(`Hotel ${n}`)).toEqual(['draft', 120]);
    });
  });
}

test('several drafts are ticked and submitted together', async ({ page }) => {
  for (const name of ['Taxi', 'Lunch']) await team[0].user.create('psa_expense', { name, psa_project: project, expense_date: '2026-03-06', amount: 12 });
  await openAs(page, app, team[0].user, 'psa_expense/view/my_expenses');
  for (const name of ['Taxi', 'Lunch']) await page.getByRole('row', { name: new RegExp(name) }).getByRole('checkbox').first().click();
  await page.getByRole('button', { name: 'Submit', exact: true }).first().click();
  const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog'));
  await expect(dialog.getByText(/^Submit 2 expense/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Run' }).click();
  await expect.poll(async () => [await statusOf('Taxi'), await statusOf('Lunch')]).toEqual([['submitted', 12], ['submitted', 12]]);
});

test('an administrator without a position reads why the amounts are closed', async ({ page }) => {
  await openAs(page, app, app.owner);
  await page.getByRole('link', { name: 'All Expenses' }).first().click();
  await expect(page.getByText('The amounts of expenses are closed to you')).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Amount' })).toHaveCount(0);
  // Nor is an expense offered to be entered, which takes an amount.
  await page.getByRole('link', { name: 'Expenses to Approve' }).first().click();
  await expect(page.getByText('Nothing waiting for your approval here')).toBeVisible();
  await expect(page.getByRole('button', { name: /^(New|Import)/ })).toHaveCount(0);
});
