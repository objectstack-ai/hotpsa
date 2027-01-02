// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { devices, expect, test } from '@playwright/test';
import { expectOk, startApp, type RunningApp } from '../kit/app';
import { addJob, inPeople, people, putOnJob, rateCard, staffedProject, type Person } from '../kit/people';
import { openAs } from './sign-in';

/** A project accountant enters what somebody costs from a day on, and sees what an hour cost and where a cost is missing. */
let app: RunningApp;
let finance: Person;
let manager: Person;
let entry: string;
let name: string;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  app = await startApp('objectstack.config.ts');
  [manager] = await people(app, 1, 'psa_project_manager');
  [finance] = await people(app, 1, 'psa_finance');
  const [ana, ben] = await people(app, 2, 'psa_team_member');
  await inPeople(app, manager, { sees_cost: true });
  await staffedProject(app, manager, [ana], 'Whole Cost');
  const project = await staffedProject(app, manager, [], 'Cost Missing');
  const card = await rateCard(app, 'No usual cost', { bill_rate: 150 } as { bill_rate: number; cost_rate: number });
  const job = await addJob(app, manager, project.id, 'Advice', { rate_card: card.id });
  await putOnJob(app, manager, project.id, ben, job);
  const booked = await ben.user.create('psa_time_entry', { psa_project: project.id, entry_date: '2026-03-04', hours: 8 });
  entry = booked.id;
  expectOk(await ben.user.call('PATCH', `/data/psa_timesheet/${booked.psa_timesheet}`, { status: 'submitted' }), 'submit');
  const { id: person } = await inPeople(app, ana);
  name = ana.user.email.split('@')[0];
  await finance.user.create('psa_person_cost', { person, valid_from: '2026-01-01', cost_rate: 80 });
});
test.afterAll(() => app?.stop());

const { defaultBrowserType: _, ...iPhone } = devices['iPhone 13']; // a describe block cannot change the browser
for (const [screen, use, day, cost] of [['a computer', {}, '04/01/2026', '91'], ['a phone', iPhone, '05/01/2026', '92']] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('a project accountant adds a cost from a day on', async ({ page }) => {
      await openAs(page, app, finance.user, 'psa_person_cost');
      await expect(page.getByText('80.00').first()).toBeVisible();
      await page.getByRole('button', { name: /^(New|Add|Create)\b/ }).first().click();
      const form = page.getByRole('dialog', { name: 'Create Cost of a Person' });
      await form.getByRole('button', { name: 'Person' }).or(form.getByRole('combobox', { name: 'Person' })).first().click();
      await page.getByRole('option', { name: new RegExp(`^${name}`) }).click();
      await form.getByLabel('Valid From').fill(day);
      await form.getByLabel('Cost of an Hour').fill(cost);
      await form.getByRole('button', { name: 'Create', exact: true }).click();
      await expect(form).toBeHidden();
      await expect(page.getByText(`${cost}.00`).first()).toBeVisible();
    });

    test('hours without a cost say so, and so does their project', async ({ page }) => {
      await openAs(page, app, finance.user, `psa_time_entry/record/${entry}`);
      await page.getByText('Cost and Billing').click();
      await expect(page.getByText('Cost Comes From')).toBeVisible();
      await expect(page.getByText('None', { exact: true })).toBeVisible();
      await page.goto(`${app.origin}/_console/apps/app.objectstack.hotpsa/psa_project_cost`);
      await page.getByText('Cost Missing').first().click();
      await expect(page.getByText('Cost Incomplete').last()).toBeVisible();
      await expect(page.getByText('Yes', { exact: true })).toBeVisible();
      await expect(page.getByText('10,000.00')).toHaveCount(0);
    });
  });
}

test('an administrator without a position reads why they see no cost there', async ({ page }) => {
  await openAs(page, app, app.owner);
  await page.getByText('People', { exact: true }).first().click();
  await page.getByText('Cost of People').first().click();
  await expect(page.getByText('What people cost is closed to you')).toBeVisible();
  await expect(page.getByText('80.00')).toHaveCount(0);
});
